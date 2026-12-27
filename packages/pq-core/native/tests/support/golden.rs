//! Source E golden vectors: the one definition shared by the generator
//! (`examples/gen_golden.rs`) and the regeneration test (`tests/golden.rs`).
//!
//! Everything derives from labels with SHA-256. No clock and no OS randomness, so
//! two runs are byte-identical.

use super::hex;
use rwa_vault_pq_core::{
    decapsulate, encapsulate_with_m, falcon_keygen_from_entropy, falcon_sign_from_entropy,
    keygen_from_seed, metadata, sign_deterministic, AlgorithmKind, Ciphertext, PqAlgorithm,
    PrivateKey, PublicKey,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const NOTICE: &str =
    "PUBLIC TEST KEYS. Every private key here is published. Never use one outside this test suite.";

pub const ALGORITHMS: [PqAlgorithm; 6] = [
    PqAlgorithm::Falcon512,
    PqAlgorithm::MlDsa44,
    PqAlgorithm::MlDsa65,
    PqAlgorithm::SlhDsaSha2_128s,
    PqAlgorithm::MlKem768,
    PqAlgorithm::MlKem1024,
];

pub struct File {
    pub name: String,
    pub contents: String,
}

/// SHA-256(label || "|" || counter as u32 BE), concatenated and truncated.
fn derive(algorithm: &str, case: &str, purpose: &str, length: usize) -> Vec<u8> {
    let label = format!("rwa-vault/pq-core/golden/v1|{algorithm}|{case}|{purpose}|");
    let mut out = Vec::new();
    let mut counter = 0u32;
    while out.len() < length {
        let mut hash = Sha256::new();
        hash.update(label.as_bytes());
        hash.update(counter.to_be_bytes());
        out.extend_from_slice(&hash.finalize());
        counter += 1;
    }
    out.truncate(length);
    out
}

fn keygen(algorithm: PqAlgorithm, seed: &[u8]) -> (PublicKey, PrivateKey) {
    if algorithm == PqAlgorithm::Falcon512 {
        falcon_keygen_from_entropy(seed)
    } else {
        keygen_from_seed(algorithm, seed)
    }
    .expect("golden key generation")
}

fn seed_bytes(algorithm: PqAlgorithm) -> usize {
    match algorithm {
        PqAlgorithm::Falcon512 | PqAlgorithm::SlhDsaSha2_128s => 48,
        PqAlgorithm::MlDsa44 | PqAlgorithm::MlDsa65 => 32,
        PqAlgorithm::MlKem768 | PqAlgorithm::MlKem1024 => 64,
    }
}

fn signature_cases(algorithm: PqAlgorithm) -> Vec<Value> {
    let name = metadata(algorithm).identifier;
    // (id, message length, what is corrupted after signing)
    let plan = [
        ("valid-empty-message", 0, None),
        ("valid-one-byte", 1, None),
        ("valid-32-bytes", 32, None),
        ("valid-300-bytes", 300, None),
        ("invalid-signature-bit", 32, Some("signature")),
        ("invalid-message-bit", 32, Some("message")),
        ("invalid-other-key", 32, Some("publicKey")),
    ];
    // SLH-DSA signing is slow and every case is independent.
    std::thread::scope(|scope| {
        let workers: Vec<_> = plan
            .into_iter()
            .map(|(case, message_bytes, corrupted)| {
                scope.spawn(move || {
                    let seed = derive(name, case, "seed", seed_bytes(algorithm));
                    let (public_key, private_key) = keygen(algorithm, &seed);
                    let mut message = derive(name, case, "message", message_bytes);
                    let randomness = match algorithm {
                        PqAlgorithm::Falcon512 => derive(name, case, "signing", 88),
                        // PK.seed is FIPS 205's deterministic variant, which is
                        // also what the production signer uses.
                        PqAlgorithm::SlhDsaSha2_128s => seed[32..].to_vec(),
                        _ => derive(name, case, "signing", 32),
                    };
                    let signature = if algorithm == PqAlgorithm::Falcon512 {
                        falcon_sign_from_entropy(&private_key, &message, &randomness)
                    } else {
                        sign_deterministic(algorithm, &private_key, &message, &[], &randomness)
                    }
                    .expect("golden signature");

                    let mut signature = signature.as_bytes().to_vec();
                    let mut public_key = public_key.as_bytes().to_vec();
                    match corrupted {
                        None => {}
                        // Byte 1 keeps Falcon's header intact: it is the nonce.
                        Some("signature") => signature[1] ^= 0x01,
                        Some("message") => message[0] ^= 0x01,
                        Some(_) => {
                            let other = derive(name, case, "other-seed", seed.len());
                            public_key = keygen(algorithm, &other).0.as_bytes().to_vec();
                        }
                    }
                    json!({
                        "id": format!("{name}/{case}"),
                        "algorithm": name,
                        "seed": hex::encode(&seed),
                        "signingRandomness": hex::encode(&randomness),
                        "publicKey": hex::encode(&public_key),
                        "privateKey": hex::encode(private_key.as_bytes()),
                        "message": hex::encode(&message),
                        "signature": hex::encode(&signature),
                        "corrupted": corrupted,
                        "valid": corrupted.is_none(),
                    })
                })
            })
            .collect();
        workers
            .into_iter()
            .map(|worker| worker.join().expect("golden worker"))
            .collect()
    })
}

fn kem_cases(algorithm: PqAlgorithm) -> Vec<Value> {
    let name = metadata(algorithm).identifier;
    let last = metadata(algorithm).ciphertext_bytes.expect("KEM row") - 1;
    // (id, ciphertext byte flipped after encapsulation)
    [
        ("shared-secret-1", None),
        ("shared-secret-2", None),
        ("shared-secret-3", None),
        ("implicit-rejection-first-byte", Some(0)),
        ("implicit-rejection-last-byte", Some(last)),
    ]
    .into_iter()
    .map(|(case, flipped)| {
        let seed = derive(name, case, "seed", seed_bytes(algorithm));
        let (public_key, private_key) = keygen(algorithm, &seed);
        let message = derive(name, case, "message", 32);
        let sender = encapsulate_with_m(algorithm, &public_key, &message).expect("encapsulation");
        let mut ciphertext = sender.ciphertext().as_bytes().to_vec();
        let mut secret = sender.shared_secret().as_bytes().to_vec();
        if let Some(position) = flipped {
            ciphertext[position] ^= 0x01;
            let rejected = decapsulate(
                algorithm,
                &private_key,
                &Ciphertext::new(ciphertext.clone()),
            )
            .expect("implicit rejection returns a secret")
            .as_bytes()
            .to_vec();
            assert_ne!(
                rejected, secret,
                "{name}/{case}: ciphertext was not rejected"
            );
            secret = rejected;
        }
        json!({
            "id": format!("{name}/{case}"),
            "algorithm": name,
            "seed": hex::encode(&seed),
            "publicKey": hex::encode(public_key.as_bytes()),
            "privateKey": hex::encode(private_key.as_bytes()),
            "message": hex::encode(&message),
            "ciphertext": hex::encode(&ciphertext),
            "sharedSecret": hex::encode(&secret),
            "implicitRejection": flipped.is_some(),
        })
    })
    .collect()
}

fn pretty(value: &Value) -> String {
    serde_json::to_string_pretty(value).expect("serialise golden vectors") + "\n"
}

/// Every file of `vectors/project/v1/`, in a stable order.
pub fn build() -> Vec<File> {
    let mut files = Vec::new();
    let mut listing = Vec::new();
    let mut total = 0;
    for algorithm in ALGORITHMS {
        let row = metadata(algorithm);
        let cases = match row.kind {
            AlgorithmKind::Signature => signature_cases(algorithm),
            AlgorithmKind::Kem => kem_cases(algorithm),
        };
        let name = format!("{}.json", row.identifier);
        total += cases.len();
        listing.push(json!({
            "file": name,
            "algorithm": row.identifier,
            "caseCount": cases.len(),
        }));
        files.push(File {
            name,
            contents: pretty(&json!({
                "notice": NOTICE,
                "version": "v1",
                "algorithm": row.identifier,
                "caseCount": cases.len(),
                "cases": cases,
            })),
        });
    }
    files.push(File {
        name: "index.json".to_string(),
        contents: pretty(&json!({
            "notice": NOTICE,
            "version": "v1",
            "caseCount": total,
            "files": listing,
        })),
    });
    let mut sums = String::new();
    for file in &files {
        let digest = Sha256::digest(file.contents.as_bytes());
        sums += &format!("{}  {}\n", hex::encode(&digest), file.name);
    }
    files.push(File {
        name: "SHA256SUMS".to_string(),
        contents: sums,
    });
    files
}
