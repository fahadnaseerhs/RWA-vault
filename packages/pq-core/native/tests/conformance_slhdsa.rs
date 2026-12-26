//! Source A for SLH-DSA-SHA2-128s (S4-04). Signing runs here, never in the addon
//! (ADR 0005).
#![cfg(feature = "kat")]

mod support;

use rwa_vault_pq_core::PqAlgorithm;
use support::signature_acvp::Scheme;

#[test]
fn acvp_slh_dsa() {
    let outcome = Scheme {
        prefix: "SLH-DSA",
        suffix: "FIPS205",
        parameter_sets: &[("SLH-DSA-SHA2-128s", PqAlgorithm::SlhDsaSha2_128s)],
        seed_fields: &["skSeed", "skPrf", "pkSeed"],
        randomizer_field: "additionalRandomness",
        // sk = SK.seed || SK.prf || PK.seed || PK.root.
        deterministic_randomizer: |sk| sk[32..48].to_vec(),
    }
    .run_all();
    support::results::finish("slhdsa", outcome.rows, outcome.skipped_groups);
}
