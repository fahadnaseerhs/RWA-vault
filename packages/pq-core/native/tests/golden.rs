//! Source E in Rust (S4-10, S4-11): the committed files must equal a fresh
//! regeneration, and every case must give its recorded verdict or secret through
//! the production API.
#![cfg(feature = "kat")]

mod support;

use rwa_vault_pq_core::{
    decapsulate, metadata, verify, Ciphertext, PqAlgorithm, PrivateKey, PublicKey, Signature,
};
use serde_json::Value;
use sha2::{Digest, Sha256};
use support::golden::{build, ALGORITHMS};
use support::hex;
use support::results::{finish, same, Row};

fn read(name: &str) -> String {
    let path = support::package_root()
        .join("vectors/project/v1")
        .join(name);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// SHA-256 of `vectors/project/v1/SHA256SUMS` as merged in PR 83. SHA256SUMS lists the
/// hash of every other v1 file, so this one value freezes all of v1. The regeneration test
/// alone cannot: a generator change regenerates the files and still agrees with them
/// (Debugger finding 5, 2026-12-27). Changing this constant means a new version, not v1.
const V1_SHA256SUMS_DIGEST: &str =
    "ce5ad9ae14ea02e844a11b2d47a3820d0920c50ffa2446cf6c5e787e0580c735";

#[test]
fn v1_checksum_manifest_is_pinned() {
    let path = support::package_root().join("vectors/project/v1/SHA256SUMS");
    let bytes = std::fs::read(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    assert_eq!(
        hex::encode(&Sha256::digest(&bytes)),
        V1_SHA256SUMS_DIGEST,
        "vectors/project/v1/SHA256SUMS changed; v1 is frozen, so a change means v2"
    );
}

#[test]
fn committed_files_equal_a_fresh_regeneration() {
    let files = build();
    for file in &files {
        assert!(
            read(&file.name) == file.contents,
            "{} differs from regeneration; v1 is frozen, so a change means v2",
            file.name
        );
    }
    let mut on_disk: Vec<String> =
        std::fs::read_dir(support::package_root().join("vectors/project/v1"))
            .expect("golden directory")
            .map(|entry| {
                entry
                    .expect("entry")
                    .file_name()
                    .into_string()
                    .expect("name")
            })
            .collect();
    let mut expected: Vec<String> = files.into_iter().map(|file| file.name).collect();
    on_disk.sort();
    expected.sort();
    assert_eq!(on_disk, expected);
}

fn check(algorithm: PqAlgorithm, case: &Value) -> Result<(), String> {
    let bytes = |name: &str| hex::decode(case[name].as_str().expect("hex field"));
    if case["signature"].is_string() {
        let verdict = verify(
            algorithm,
            &PublicKey::new(bytes("publicKey")),
            &bytes("message"),
            &Signature::new(bytes("signature")),
        );
        let expected = case["valid"].as_bool().expect("valid");
        if verdict == Ok(expected) {
            Ok(())
        } else {
            Err(format!("verify {verdict:?}, expected Ok({expected})"))
        }
    } else {
        let secret = decapsulate(
            algorithm,
            &PrivateKey::new(bytes("privateKey")),
            &Ciphertext::new(bytes("ciphertext")),
        )
        .map_err(|error| error.to_string())?;
        same("sharedSecret", secret.as_bytes(), &bytes("sharedSecret"))
    }
}

#[test]
fn every_committed_case_holds() {
    let index: Value = serde_json::from_str(&read("index.json")).expect("index.json");
    let mut rows = Vec::new();
    let mut executed = 0;
    for algorithm in ALGORITHMS {
        let name = metadata(algorithm).identifier;
        let file: Value =
            serde_json::from_str(&read(&format!("{name}.json"))).expect("golden JSON");
        let mut row = Row::new("E", name, "golden-rust");
        let cases = file["cases"].as_array().expect("cases");
        assert_eq!(file["caseCount"].as_u64(), Some(cases.len() as u64));
        for case in cases {
            row.record(case["id"].as_str().expect("id"), check(algorithm, case));
            executed += 1;
        }
        rows.push(row);
    }
    assert_eq!(index["caseCount"].as_u64(), Some(executed));
    finish("golden-rust", rows, Vec::new());
}
