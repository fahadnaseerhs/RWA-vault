//! The ACVP signature flow shared by ML-DSA and SLH-DSA.

use super::acvp::{self, Case, Group};
use super::cases::OracleCases;
use super::parallel;
use super::results::{same, Row};
use rwa_vault_pq_core::{
    kat_verify_with_context, keygen_from_seed, metadata, sign_deterministic, verify, PqAlgorithm,
    PqError, PrivateKey, PublicKey, Signature,
};
use serde_json::{json, Value};

/// How one FIPS maps onto the hooks. `parameter_sets` pairs ACVP names with ours.
pub struct Scheme {
    pub prefix: &'static str,
    pub suffix: &'static str,
    pub parameter_sets: &'static [(&'static str, PqAlgorithm)],
    /// Concatenated in order to form the key-generation seed.
    pub seed_fields: &'static [&'static str],
    pub randomizer_field: &'static str,
    /// The randomizer of a deterministic group, from the private key.
    pub deterministic_randomizer: fn(&[u8]) -> Vec<u8>,
}

#[derive(Default)]
pub struct Outcome {
    pub rows: Vec<Row>,
    pub skipped_groups: Vec<Value>,
    pub oracle: OracleCases,
}

impl Scheme {
    fn set(&self, mode: &str) -> String {
        format!("{}-{mode}-{}", self.prefix, self.suffix)
    }

    /// Run `check` over every selected case of `mode`, in parallel.
    fn run<T: Send>(
        &self,
        mode: &'static str,
        outcome: &mut Outcome,
        check: impl Fn(PqAlgorithm, &Group, &Case) -> Result<T, String> + Sync,
        mut accept: impl FnMut(&mut OracleCases, PqAlgorithm, &Case, T),
    ) {
        let groups = acvp::load(&self.set(mode));
        for group in &groups {
            let name = group.text("parameterSet");
            if !self.parameter_sets.iter().any(|(acvp, _)| *acvp == name) {
                outcome.skipped_groups.push(json!({
                    "set": group.set, "tgId": group.id, "parameterSet": name,
                    "cases": group.cases.len(), "reason": "parameter set is not in ADR 0002",
                }));
            }
        }
        for (acvp_name, algorithm) in self.parameter_sets {
            let mut row = Row::new("A", metadata(*algorithm).identifier, mode);
            for group in groups
                .iter()
                .filter(|g| g.text("parameterSet") == *acvp_name)
            {
                if mode != "keyGen" {
                    if let Some(reason) = group.signature_skip_reason() {
                        row.skip(group.cases.len(), format!("tg{}: {reason}", group.id));
                        continue;
                    }
                    let empty = group.cases.iter().filter(|c| c.input("context").is_empty());
                    row.note(format!(
                        "tg{}: {} cases, {} with an empty context",
                        group.id,
                        group.cases.len(),
                        empty.count()
                    ));
                }
                let results: Vec<Result<T, String>> =
                    parallel(&group.cases, |case| check(*algorithm, group, case));
                for (case, result) in group.cases.iter().zip(results) {
                    match result {
                        Ok(value) => {
                            row.record(&case.id, Ok(()));
                            accept(&mut outcome.oracle, *algorithm, case, value);
                        }
                        Err(reason) => row.record(&case.id, Err(reason)),
                    }
                }
            }
            outcome.rows.push(row);
        }
    }

    pub fn run_all(&self) -> Outcome {
        let mut outcome = Outcome::default();
        self.run(
            "keyGen",
            &mut outcome,
            |algorithm, _, case| {
                let seed: Vec<u8> = self
                    .seed_fields
                    .iter()
                    .flat_map(|f| case.input(f))
                    .collect();
                let (pk, sk) = keygen_from_seed(algorithm, &seed).map_err(|e| e.to_string())?;
                same("pk", pk.as_bytes(), &case.output("pk"))?;
                same("sk", sk.as_bytes(), &case.output("sk"))
            },
            |_, _, _, ()| {},
        );
        self.run(
            "sigGen",
            &mut outcome,
            |algorithm, group, case| {
                let sk = case.input("sk");
                let randomizer = if group.deterministic() {
                    (self.deterministic_randomizer)(&sk)
                } else {
                    case.input(self.randomizer_field)
                };
                let signature = sign_deterministic(
                    algorithm,
                    &PrivateKey::new(sk),
                    &case.input("message"),
                    &case.input("context"),
                    &randomizer,
                )
                .map_err(|e| e.to_string())?;
                same("signature", signature.as_bytes(), &case.output("signature"))
            },
            |_, _, _, ()| {},
        );
        self.run(
            "sigVer",
            &mut outcome,
            |algorithm, _, case| verify_case(algorithm, case),
            |oracle, algorithm, case, verdict| {
                let signature = case.input("signature");
                let row = metadata(algorithm);
                // The oracle has no SLH-DSA, and its API refuses wrong lengths.
                if algorithm != PqAlgorithm::SlhDsaSha2_128s
                    && Some(signature.len()) == row.signature_bytes
                {
                    oracle.signature(
                        row.identifier,
                        &case.input("pk"),
                        &case.input("message"),
                        &case.input("context"),
                        &signature,
                        verdict,
                    );
                }
            },
        );
        outcome
    }
}

fn verify_case(algorithm: PqAlgorithm, case: &Case) -> Result<bool, String> {
    let public_key = PublicKey::new(case.input("pk"));
    let (message, context) = (case.input("message"), case.input("context"));
    let signature = Signature::new(case.input("signature"));
    let malformed = Some(signature.len()) != metadata(algorithm).signature_bytes;

    let result = kat_verify_with_context(algorithm, &public_key, &message, &context, &signature);
    if context.is_empty() {
        // The only context the production API has: both paths must agree.
        let production = verify(algorithm, &public_key, &message, &signature);
        if production != result {
            return Err(format!(
                "production verify {production:?} != hook {result:?}"
            ));
        }
    }
    let verdict = match result {
        Ok(verdict) if !malformed => verdict,
        // A rejection only because the vector itself has a wrong-length signature.
        Err(PqError::MalformedSignature) if malformed => false,
        other => return Err(format!("unexpected verify result {other:?}")),
    };
    if verdict == case.test_passed() {
        Ok(verdict)
    } else {
        Err(format!(
            "verdict {verdict}, vector says {}",
            case.test_passed()
        ))
    }
}
