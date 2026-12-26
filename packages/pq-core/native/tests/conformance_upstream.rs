//! Source C (S4-08): regenerate PQClean's own NIST-KAT record per scheme and
//! compare its SHA-256 with `nistkat-sha256` in META.yml at the vendored commit.
//!
//! This is a build-correctness check on `build.rs`, not standards conformance
//! (ADR 0009, ADR 0032). It mirrors PQClean's `test/crypto_{sign,kem}/nistkat.c`.
#![cfg(feature = "kat")]

mod support;

use rwa_vault_pq_core::{
    decapsulate, encapsulate_with_m, falcon_keygen_from_entropy, falcon_sign_from_entropy,
    keygen_from_seed, metadata, sign_deterministic, verify, PqAlgorithm,
};
use sha2::{Digest, Sha256};
use support::cases::OracleCases;
use support::drbg::NistDrbg;
use support::hex;
use support::results::{finish, Row};

fn line(name: &str, bytes: &[u8]) -> String {
    format!("{name} = {}\n", hex::encode_upper(bytes))
}

fn signature_record(algorithm: PqAlgorithm, oracle: &mut OracleCases) -> String {
    let mut outer = NistDrbg::new(&(0..48).collect::<Vec<u8>>());
    let seed = outer.draw(48);
    let message = outer.draw(33);
    let mut inner = NistDrbg::new(&seed);
    let (pk, sk, signature) = if algorithm == PqAlgorithm::Falcon512 {
        let (pk, sk) = falcon_keygen_from_entropy(&inner.draw(48)).expect("keygen");
        let entropy = inner.draw_falcon_signing_entropy();
        let signature = falcon_sign_from_entropy(&sk, &message, &entropy).expect("sign");
        (pk, sk, signature)
    } else {
        let (pk, sk) = keygen_from_seed(algorithm, &inner.draw(32)).expect("keygen");
        let signature =
            sign_deterministic(algorithm, &sk, &message, &[], &inner.draw(32)).expect("sign");
        (pk, sk, signature)
    };
    let verdict = verify(algorithm, &pk, &message, &signature).expect("verify");
    oracle.signature(
        metadata(algorithm).identifier,
        pk.as_bytes(),
        &message,
        &[],
        signature.as_bytes(),
        verdict,
    );
    // PQClean's attached form for these schemes is signature || message.
    let sm = [signature.as_bytes(), &message].concat();
    [
        "count = 0\n".to_string(),
        line("seed", &seed),
        "mlen = 33\n".to_string(),
        line("msg", &message),
        line("pk", pk.as_bytes()),
        line("sk", sk.as_bytes()),
        format!("smlen = {}\n", sm.len()),
        line("sm", &sm),
    ]
    .concat()
}

fn kem_record(algorithm: PqAlgorithm, oracle: &mut OracleCases) -> String {
    let seed = NistDrbg::new(&(0..48).collect::<Vec<u8>>()).draw(48);
    let mut inner = NistDrbg::new(&seed);
    let (pk, sk) = keygen_from_seed(algorithm, &inner.draw(64)).expect("keygen");
    let sender = encapsulate_with_m(algorithm, &pk, &inner.draw(32)).expect("encapsulate");
    let received = decapsulate(algorithm, &sk, sender.ciphertext()).expect("decapsulate");
    oracle.decapsulation(
        metadata(algorithm).identifier,
        sk.as_bytes(),
        sender.ciphertext().as_bytes(),
        received.as_bytes(),
    );
    [
        "count = 0\n".to_string(),
        line("seed", &seed),
        line("pk", pk.as_bytes()),
        line("sk", sk.as_bytes()),
        line("ct", sender.ciphertext().as_bytes()),
        line("ss", sender.shared_secret().as_bytes()),
    ]
    .concat()
}

#[test]
fn pqclean_nistkat_hashes() {
    let mut oracle = OracleCases::default();
    let mut rows = Vec::new();
    for (algorithm, scheme) in [
        (PqAlgorithm::Falcon512, "crypto_sign/falcon-padded-512"),
        (PqAlgorithm::MlDsa44, "crypto_sign/ml-dsa-44"),
        (PqAlgorithm::MlDsa65, "crypto_sign/ml-dsa-65"),
        (PqAlgorithm::MlKem768, "crypto_kem/ml-kem-768"),
        (PqAlgorithm::MlKem1024, "crypto_kem/ml-kem-1024"),
    ] {
        let meta = support::read_fetched(&format!("pqclean/{scheme}/META.yml"));
        let expected = meta
            .lines()
            .find_map(|line| line.strip_prefix("nistkat-sha256:"))
            .unwrap_or_else(|| panic!("{scheme}: META.yml has no nistkat-sha256"))
            .trim();
        let record = if scheme.starts_with("crypto_sign") {
            signature_record(algorithm, &mut oracle)
        } else {
            kem_record(algorithm, &mut oracle)
        };
        let actual = hex::encode(&Sha256::digest(record.as_bytes()));
        let mut row = Row::new("C", metadata(algorithm).identifier, "nistkat");
        row.record(
            scheme,
            if actual == expected {
                Ok(())
            } else {
                Err(format!("nistkat-sha256 {actual} != upstream {expected}"))
            },
        );
        rows.push(row);
    }
    oracle.write("upstream");
    finish("upstream", rows, Vec::new());
}
