//! The native half of the cross-runtime suite (S4-15). Production API only.
//!
//!     cross_runtime emit   <artifact-directory> <sources, e.g. A,B,E>
//!     cross_runtime verify <artifact-directory>
//!
//! `emit` signs or encapsulates natively with keys from the named sources and
//! writes `native-cases.json`. The browser checks those, signs or encapsulates
//! with the same keys, and posts `wasm-cases.json`, which `verify` checks here.
//! Native SLH-DSA signatures come from this crate: the addon refuses them (Q03).

#[path = "../tests/support/mod.rs"]
mod support;

use rwa_vault_pq_core::{
    decapsulate, encapsulate, metadata, sign, verify, AlgorithmKind, Ciphertext, PqAlgorithm,
    PrivateKey, PublicKey, Signature, ALGORITHM_METADATA,
};
use serde_json::{json, Value};
use std::path::Path;
use support::results::{finish, same, Row};
use support::{acvp, falcon_kat, hex, package_root, parallel, read_fetched};

/// Key material and a message from one published case.
struct Input {
    source: &'static str,
    id: String,
    algorithm: PqAlgorithm,
    public_key: Vec<u8>,
    private_key: Vec<u8>,
    message: Vec<u8>,
}

fn algorithm(identifier: &str) -> PqAlgorithm {
    ALGORITHM_METADATA
        .iter()
        .find(|row| row.identifier == identifier)
        .unwrap_or_else(|| panic!("unknown algorithm {identifier}"))
        .algorithm
}

/// ACVP keyGen key pairs, with messages from the matching sigGen set.
fn source_a() -> Vec<Input> {
    let mut inputs = Vec::new();
    for (keys, messages, sets, pk, sk) in [
        (
            "ML-DSA-keyGen-FIPS204",
            Some("ML-DSA-sigGen-FIPS204"),
            &[("ML-DSA-44", "ml-dsa-44"), ("ML-DSA-65", "ml-dsa-65")][..],
            "pk",
            "sk",
        ),
        (
            "SLH-DSA-keyGen-FIPS205",
            Some("SLH-DSA-sigGen-FIPS205"),
            &[("SLH-DSA-SHA2-128s", "slh-dsa-sha2-128s")][..],
            "pk",
            "sk",
        ),
        (
            "ML-KEM-keyGen-FIPS203",
            None,
            &[("ML-KEM-768", "ml-kem-768"), ("ML-KEM-1024", "ml-kem-1024")][..],
            "ek",
            "dk",
        ),
    ] {
        let key_groups = acvp::load(keys);
        let message_groups = messages.map(acvp::load).unwrap_or_default();
        for (acvp_name, identifier) in sets {
            let pool: Vec<Vec<u8>> = message_groups
                .iter()
                .filter(|group| group.text("parameterSet") == *acvp_name)
                .filter(|group| group.signature_skip_reason().is_none())
                .flat_map(|group| group.cases.iter().map(|case| case.input("message")))
                .collect();
            for group in key_groups
                .iter()
                .filter(|group| group.text("parameterSet") == *acvp_name)
            {
                for (position, case) in group.cases.iter().enumerate() {
                    inputs.push(Input {
                        source: "A",
                        id: case.id.clone(),
                        algorithm: algorithm(identifier),
                        public_key: case.output(pk),
                        private_key: case.output(sk),
                        message: if pool.is_empty() {
                            Vec::new()
                        } else {
                            pool[position % pool.len()].clone()
                        },
                    });
                }
            }
        }
    }
    inputs
}

fn source_b() -> Vec<Input> {
    falcon_kat::parse(&read_fetched("falcon-round3/falcon512-KAT.rsp"))
        .into_iter()
        .map(|entry| Input {
            source: "B",
            id: format!("falcon512-KAT/{}", entry.count),
            algorithm: PqAlgorithm::Falcon512,
            public_key: entry.public_key,
            private_key: entry.private_key,
            message: entry.message,
        })
        .collect()
}

/// Golden cases whose recorded key pair and message are intact.
fn source_e() -> Vec<Input> {
    let mut inputs = Vec::new();
    for row in &ALGORITHM_METADATA {
        let path = package_root().join(format!("vectors/project/v1/{}.json", row.identifier));
        let file = read_json(&path);
        for case in file["cases"].as_array().expect("cases") {
            if case["valid"] == json!(false) || case["implicitRejection"] == json!(true) {
                continue;
            }
            inputs.push(Input {
                source: "E",
                id: text(case, "id").to_string(),
                algorithm: row.algorithm,
                public_key: bytes(case, "publicKey"),
                private_key: bytes(case, "privateKey"),
                message: bytes(case, "message"),
            });
        }
    }
    inputs
}

fn text<'a>(value: &'a Value, name: &str) -> &'a str {
    value[name]
        .as_str()
        .unwrap_or_else(|| panic!("missing field `{name}`"))
}

fn bytes(value: &Value, name: &str) -> Vec<u8> {
    hex::decode(text(value, name))
}

fn read_json(path: &Path) -> Value {
    let contents =
        std::fs::read_to_string(path).unwrap_or_else(|error| panic!("{}: {error}", path.display()));
    serde_json::from_str(&contents).unwrap_or_else(|error| panic!("{}: {error}", path.display()))
}

fn emit(directory: &Path, sources: &str) {
    let inputs: Vec<Input> = sources
        .split(',')
        .flat_map(|source| match source {
            "A" => source_a(),
            "B" => source_b(),
            "E" => source_e(),
            other => panic!("unknown source {other:?}"),
        })
        .collect();
    let cases = parallel(&inputs, |input| {
        let row = metadata(input.algorithm);
        let mut case = json!({
            "source": input.source,
            "id": input.id,
            "algorithm": row.identifier,
            "publicKey": hex::encode(&input.public_key),
            "privateKey": hex::encode(&input.private_key),
            "message": hex::encode(&input.message),
        });
        if row.kind == AlgorithmKind::Signature {
            let key = PrivateKey::new(input.private_key.clone());
            let signature = sign(input.algorithm, &key, &input.message).expect("native signature");
            case["signature"] = json!(hex::encode(signature.as_bytes()));
        } else {
            let key = PublicKey::new(input.public_key.clone());
            let sender = encapsulate(input.algorithm, &key).expect("native encapsulation");
            case["ciphertext"] = json!(hex::encode(sender.ciphertext().as_bytes()));
            case["sharedSecret"] = json!(hex::encode(sender.shared_secret().as_bytes()));
        }
        case
    });
    std::fs::create_dir_all(directory).expect("artifact directory");
    std::fs::write(
        directory.join("native-cases.json"),
        serde_json::to_string(&json!({ "cases": cases })).expect("serialise"),
    )
    .expect("write native-cases.json");
    println!("emitted {} native cases", cases.len());
}

fn check(native: &Value, wasm: &Value) -> Result<(), String> {
    let algorithm = algorithm(text(native, "algorithm"));
    if metadata(algorithm).kind == AlgorithmKind::Signature {
        match verify(
            algorithm,
            &PublicKey::new(bytes(native, "publicKey")),
            &bytes(native, "message"),
            &Signature::new(bytes(wasm, "signature")),
        ) {
            Ok(true) => Ok(()),
            other => Err(format!("WASM signature: native verify returned {other:?}")),
        }
    } else {
        let secret = decapsulate(
            algorithm,
            &PrivateKey::new(bytes(native, "privateKey")),
            &Ciphertext::new(bytes(wasm, "ciphertext")),
        )
        .map_err(|error| error.to_string())?;
        same(
            "sharedSecret",
            secret.as_bytes(),
            &bytes(wasm, "sharedSecret"),
        )
    }
}

fn verify_wasm(directory: &Path) {
    let native = read_json(&directory.join("native-cases.json"));
    let wasm = read_json(&directory.join("wasm-cases.json"));
    let native = native["cases"].as_array().expect("native cases");
    let wasm = wasm["cases"].as_array().expect("WASM cases");
    assert_eq!(
        native.len(),
        wasm.len(),
        "the browser did not answer every case"
    );

    let pairs: Vec<_> = native.iter().zip(wasm).collect();
    let outcomes = parallel(&pairs, |(native, wasm)| {
        assert_eq!(text(native, "id"), text(wasm, "id"), "case order changed");
        check(native, wasm)
    });
    let mut rows: Vec<((String, String), Row)> = Vec::new();
    for ((native, _), outcome) in pairs.iter().zip(outcomes) {
        let key = (
            text(native, "source").to_string(),
            text(native, "algorithm").to_string(),
        );
        if !rows.iter().any(|(existing, _)| *existing == key) {
            let operation = format!("wasm-to-native ({})", key.0);
            rows.push((key.clone(), Row::new("G", &key.1, &operation)));
        }
        let row = rows.iter_mut().find(|(existing, _)| *existing == key);
        row.expect("row was just added")
            .1
            .record(text(native, "id"), outcome);
    }
    assert!(!rows.is_empty(), "no cross-runtime cases");
    finish(
        "cross-runtime",
        rows.into_iter().map(|(_, row)| row).collect(),
        Vec::new(),
    );
}

fn main() {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    match arguments.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["emit", directory, sources] => emit(Path::new(directory), sources),
        ["verify", directory] => verify_wasm(Path::new(directory)),
        _ => {
            eprintln!("usage: cross_runtime emit <directory> <A,B,E> | verify <directory>");
            std::process::exit(2);
        }
    }
}
