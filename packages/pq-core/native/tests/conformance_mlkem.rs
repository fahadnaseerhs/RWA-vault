//! Source A for ML-KEM-768 and ML-KEM-1024 (S4-03).
#![cfg(feature = "kat")]

mod support;

use rwa_vault_pq_core::{
    decapsulate, encapsulate_with_m, keygen_from_seed, metadata, Ciphertext, PqAlgorithm,
    PrivateKey, PublicKey,
};
use serde_json::json;
use support::acvp::{self, Case};
use support::cases::OracleCases;
use support::results::{finish, same, Row};

const SETS: [(&str, PqAlgorithm); 2] = [
    ("ML-KEM-768", PqAlgorithm::MlKem768),
    ("ML-KEM-1024", PqAlgorithm::MlKem1024),
];

fn key_gen(algorithm: PqAlgorithm, case: &Case) -> Result<(), String> {
    let seed = [case.input("d"), case.input("z")].concat();
    let (ek, dk) = keygen_from_seed(algorithm, &seed).map_err(|e| e.to_string())?;
    same("ek", ek.as_bytes(), &case.output("ek"))?;
    same("dk", dk.as_bytes(), &case.output("dk"))
}

fn encapsulation(algorithm: PqAlgorithm, case: &Case) -> Result<(), String> {
    let ek = PublicKey::new(case.input("ek"));
    let sender = encapsulate_with_m(algorithm, &ek, &case.input("m")).map_err(|e| e.to_string())?;
    same("c", sender.ciphertext().as_bytes(), &case.output("c"))?;
    same("k", sender.shared_secret().as_bytes(), &case.output("k"))
}

fn decapsulation(
    algorithm: PqAlgorithm,
    case: &Case,
    oracle: &mut OracleCases,
) -> Result<(), String> {
    let (dk, c) = (case.input("dk"), case.input("c"));
    let secret = decapsulate(
        algorithm,
        &PrivateKey::new(dk.clone()),
        &Ciphertext::new(c.clone()),
    )
    .map_err(|e| e.to_string())?;
    oracle.decapsulation(metadata(algorithm).identifier, &dk, &c, secret.as_bytes());
    same("k", secret.as_bytes(), &case.output("k"))
}

#[test]
fn acvp_ml_kem() {
    let key_groups = acvp::load("ML-KEM-keyGen-FIPS203");
    let kem_groups = acvp::load("ML-KEM-encapDecap-FIPS203");
    let mut oracle = OracleCases::default();
    let mut rows = Vec::new();
    let mut skipped = Vec::new();

    for group in key_groups.iter().chain(&kem_groups) {
        let name = group.text("parameterSet");
        if !SETS.iter().any(|(acvp, _)| *acvp == name) {
            skipped.push(json!({
                "set": group.set, "tgId": group.id, "parameterSet": name,
                "cases": group.cases.len(), "reason": "parameter set is not in ADR 0002",
            }));
        }
    }

    for (acvp_name, algorithm) in SETS {
        let identifier = metadata(algorithm).identifier;
        let mut key_row = Row::new("A", identifier, "keyGen");
        for group in key_groups
            .iter()
            .filter(|g| g.text("parameterSet") == acvp_name)
        {
            for case in &group.cases {
                key_row.record(&case.id, key_gen(algorithm, case));
            }
        }

        let mut encap_row = Row::new("A", identifier, "encapsulation");
        let mut decap_row = Row::new("A", identifier, "decapsulation");
        for group in kem_groups
            .iter()
            .filter(|g| g.text("parameterSet") == acvp_name)
        {
            let no_api = |what: &str| format!("tg{}: {what} has no M1 API", group.id);
            match group.text("function") {
                "encapsulation" => {
                    for case in &group.cases {
                        encap_row.record(&case.id, encapsulation(algorithm, case));
                    }
                }
                "decapsulation" => {
                    for case in &group.cases {
                        decap_row.record(&case.id, decapsulation(algorithm, case, &mut oracle));
                    }
                }
                "encapsulationKeyCheck" => {
                    encap_row.skip(group.cases.len(), no_api("encapsulationKeyCheck"));
                }
                "decapsulationKeyCheck" => {
                    decap_row.skip(group.cases.len(), no_api("decapsulationKeyCheck"));
                }
                other => panic!("tg{}: unknown ML-KEM function {other:?}", group.id),
            }
        }
        rows.extend([key_row, encap_row, decap_row]);
    }
    oracle.write("mlkem");
    finish("mlkem", rows, skipped);
}
