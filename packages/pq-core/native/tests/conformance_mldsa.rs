//! Source A for ML-DSA-44 and ML-DSA-65 (S4-02).
#![cfg(feature = "kat")]

mod support;

use rwa_vault_pq_core::PqAlgorithm;
use support::signature_acvp::Scheme;

#[test]
fn acvp_ml_dsa() {
    let outcome = Scheme {
        prefix: "ML-DSA",
        suffix: "FIPS204",
        parameter_sets: &[
            ("ML-DSA-44", PqAlgorithm::MlDsa44),
            ("ML-DSA-65", PqAlgorithm::MlDsa65),
        ],
        seed_fields: &["seed"],
        randomizer_field: "rnd",
        deterministic_randomizer: |_| vec![0; 32],
    }
    .run_all();
    outcome.oracle.write("mldsa");
    support::results::finish("mldsa", outcome.rows, outcome.skipped_groups);
}
