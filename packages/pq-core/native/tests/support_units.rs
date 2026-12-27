//! Unit tests for the conformance support code itself (S4-05, S4-07).
#![cfg(feature = "kat")]

mod support;

use serde_json::json;
use support::drbg::NistDrbg;
use support::falcon_kat::{attached_to_detached, parse, AdapterError, MAX_COMPRESSED_BYTES};
use support::hex;

#[test]
fn drbg_reproduces_the_published_nist_sequence() {
    // Entropy 00..2f is the initialisation of every NIST PQC KAT file. The first
    // two draws below are entry 0's `seed` and `msg` as NIST published them.
    let entropy: Vec<u8> = (0..48).collect();
    let mut drbg = NistDrbg::new(&entropy);
    assert_eq!(
        hex::encode_upper(&drbg.draw(48)),
        "061550234D158C5EC95595FE04EF7A25767F2E24CC2BC479D09D86DC9ABCFDE7056A8C266F9EF97ED08541DBD2E1FFA1"
    );
    assert_eq!(
        hex::encode_upper(&drbg.draw(33)),
        "D81C4D8D734FCBFBEADE3D3F8A039FAA2A2C9957E835AD55B22E75BF57BB556AC8"
    );
}

#[test]
fn drbg_draw_boundaries_change_the_output() {
    let mut split = NistDrbg::new(&[7; 48]);
    let mut joined = NistDrbg::new(&[7; 48]);
    let two = split.draw_falcon_signing_entropy();
    let one = joined.draw(88);
    assert_eq!(two[..40], one[..40]);
    assert_ne!(two[40..], one[40..]);
}

fn attached(nonce: u8, message: &[u8], header: u8, compressed: &[u8]) -> Vec<u8> {
    let length = u16::try_from(compressed.len() + 1).expect("test length");
    let mut sm = length.to_be_bytes().to_vec();
    sm.extend([nonce; 40]);
    sm.extend(message);
    sm.push(header);
    sm.extend(compressed);
    sm
}

#[test]
fn adapter_pads_to_666_bytes() {
    let out = attached_to_detached(&attached(0xaa, b"msg", 0x29, &[0x11; 600]), b"msg")
        .expect("well-formed input");
    assert_eq!(out.len(), 666);
    assert_eq!(out[0], 0x39);
    assert_eq!(out[1..41], [0xaa; 40]);
    assert_eq!(out[41..641], [0x11; 600]);
    assert_eq!(out[641..], [0; 25]);
}

#[test]
fn adapter_accepts_the_largest_value_and_never_truncates() {
    let largest = attached(1, b"", 0x29, &[0x22; MAX_COMPRESSED_BYTES]);
    assert_eq!(
        attached_to_detached(&largest, b"").expect("fits").len(),
        666
    );
    let over = attached(1, b"", 0x29, &[0x22; MAX_COMPRESSED_BYTES + 1]);
    assert_eq!(
        attached_to_detached(&over, b""),
        Err(AdapterError::TooLongForPaddedForm(626))
    );
}

#[test]
fn adapter_rejects_malformed_input() {
    let good = attached(1, b"msg", 0x29, &[0x22; 600]);
    let long = [good.clone(), vec![0]].concat();
    for wrong in [&good[..good.len() - 1], &long, &good[..10], &[][..]] {
        assert_eq!(
            attached_to_detached(wrong, b"msg"),
            Err(AdapterError::WrongLength)
        );
    }
    assert_eq!(
        attached_to_detached(&good, b"msG"),
        Err(AdapterError::MessageMismatch)
    );
    assert_eq!(
        attached_to_detached(&attached(1, b"msg", 0x39, &[0x22; 600]), b"msg"),
        Err(AdapterError::WrongHeader(0x39))
    );
    assert_eq!(
        attached_to_detached(&attached(1, b"msg", 0x29, &[]), b"msg"),
        Err(AdapterError::EmptySignature)
    );
}

#[test]
fn kat_parser_reads_request_and_response_forms() {
    let entries = parse("# Falcon-512\n\ncount = 0\nseed = 0A\nmlen = 2\nmsg = 0B0C\npk =\nsk =\nsmlen =\nsm =\n\ncount = 1\nseed = 01\nmlen = 0\nmsg = \npk = 02\nsk = 03\nsmlen = 1\nsm = 04\n");
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].message, [0x0b, 0x0c]);
    assert!(entries[0].signed_message.is_empty());
    assert_eq!(
        (entries[1].count, &entries[1].signed_message[..]),
        (1, &[4u8][..])
    );
}

#[test]
#[should_panic(expected = "no expected result for (1, 2)")]
fn acvp_prompt_without_an_expected_result_fails() {
    support::acvp::join(
        "t",
        &json!({"testGroups": [{"tgId": 1, "tests": [{"tcId": 1}, {"tcId": 2}]}]}),
        &json!({"testGroups": [{"tgId": 1, "tests": [{"tcId": 1}]}]}),
    );
}

#[test]
#[should_panic(expected = "expected results without a prompt: [(1, 2)]")]
fn acvp_expected_result_without_a_prompt_fails() {
    support::acvp::join(
        "t",
        &json!({"testGroups": [{"tgId": 1, "tests": [{"tcId": 1}]}]}),
        &json!({"testGroups": [{"tgId": 1, "tests": [{"tcId": 1}, {"tcId": 2}]}]}),
    );
}
