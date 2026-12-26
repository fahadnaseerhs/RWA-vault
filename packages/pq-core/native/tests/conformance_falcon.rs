//! Source B: the Falcon-512 Round 3 KAT (S4-06). KAT only — no CAVP exists.
#![cfg(feature = "kat")]

mod support;

use rwa_vault_pq_core::{
    falcon_keygen_from_entropy, falcon_sign_from_entropy, falcon_verify, PublicKey, Signature,
};
use support::cases::OracleCases;
use support::drbg::NistDrbg;
use support::falcon_kat::{attached_to_detached, parse, Entry};
use support::parallel;
use support::results::{finish, same, Row};

struct Outcome {
    key_gen: Result<(), String>,
    signature: Result<(), String>,
    verdict: Result<(), String>,
    detached: Option<Vec<u8>>,
}

fn run(entry: &Entry) -> Outcome {
    let mut drbg = NistDrbg::new(&entry.seed);
    let (pk, sk) = falcon_keygen_from_entropy(&drbg.draw(48)).expect("KAT key generation");
    let key_gen = same("pk", pk.as_bytes(), &entry.public_key)
        .and_then(|()| same("sk", sk.as_bytes(), &entry.private_key));

    let adapted = attached_to_detached(&entry.signed_message, &entry.message)
        .map_err(|error| format!("adapter: {error:?}"));
    let ours = falcon_sign_from_entropy(&sk, &entry.message, &drbg.draw_falcon_signing_entropy())
        .expect("KAT signing");
    let signature = adapted
        .as_ref()
        .map_err(Clone::clone)
        .and_then(|expected| same("signature", ours.as_bytes(), expected));

    // Verify the published signature under the published key, not our own output.
    let verdict = adapted.as_ref().map_err(Clone::clone).and_then(|expected| {
        let published = PublicKey::new(entry.public_key.clone());
        match falcon_verify(
            &published,
            &entry.message,
            &Signature::new(expected.clone()),
        ) {
            Ok(true) => Ok(()),
            other => Err(format!("published signature: verify returned {other:?}")),
        }
    });
    Outcome {
        key_gen,
        signature,
        verdict,
        detached: adapted.ok(),
    }
}

#[test]
fn round_3_kat() {
    let request = parse(&support::read_fetched("falcon-round3/falcon512-KAT.req"));
    let response_text = support::read_fetched("falcon-round3/falcon512-KAT.rsp");
    let response = parse(&response_text);
    let declared = response_text
        .lines()
        .filter(|line| line.starts_with("count ="))
        .count();
    assert_eq!(response.len(), declared, "parser dropped .rsp entries");
    assert_eq!(
        request.len(),
        declared,
        ".req and .rsp disagree on the entry count"
    );
    for (req, rsp) in request.iter().zip(&response) {
        assert_eq!(
            (req.count, &req.seed, &req.message),
            (rsp.count, &rsp.seed, &rsp.message)
        );
    }

    let mut rows = ["keyGen", "sigGen", "sigVer"].map(|op| Row::new("B", "falcon-512", op));
    let mut oracle = OracleCases::default();
    let outcomes = parallel(&response, run);
    assert_eq!(outcomes.len(), declared);
    for (entry, outcome) in response.iter().zip(outcomes) {
        let id = format!("falcon512-KAT/{}", entry.count);
        let verified = outcome.verdict.is_ok();
        rows[0].record(&id, outcome.key_gen);
        rows[1].record(&id, outcome.signature);
        rows[2].record(&id, outcome.verdict);
        if let Some(detached) = outcome.detached {
            oracle.signature(
                "falcon-512",
                &entry.public_key,
                &entry.message,
                &[],
                &detached,
                verified,
            );
        }
    }
    oracle.write("falcon");
    finish("falcon", rows.into(), Vec::new());
}
