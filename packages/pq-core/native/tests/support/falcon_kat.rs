//! Falcon Round 3 `.req`/`.rsp` parser and the attached-to-detached adapter.

use super::hex;

const NONCE_BYTES: usize = 40;
const SIGNATURE_BYTES: usize = 666;
/// Room for the compressed value in the padded form: 666 - header - nonce.
pub const MAX_COMPRESSED_BYTES: usize = SIGNATURE_BYTES - 1 - NONCE_BYTES;
/// Round 3 attached-form header: compressed encoding, logn = 9.
const ATTACHED_HEADER: u8 = 0x29;
/// Falcon-padded-512 header (ADR 0006).
const PADDED_HEADER: u8 = 0x39;

#[derive(Debug, PartialEq, Eq)]
pub enum AdapterError {
    /// `sm` is not exactly `2 + 40 + mlen + len` bytes.
    WrongLength,
    /// The length prefix leaves no compressed value after the header.
    EmptySignature,
    WrongHeader(u8),
    MessageMismatch,
    /// The compressed value cannot be padded to 666 bytes. Never truncated.
    TooLongForPaddedForm(usize),
}

/// Convert `len(2, BE) || nonce(40) || msg || 0x29 || s` to
/// `0x39 || nonce(40) || s || zeros`, exactly 666 bytes.
pub fn attached_to_detached(sm: &[u8], message: &[u8]) -> Result<Vec<u8>, AdapterError> {
    let prefix = 2 + NONCE_BYTES + message.len();
    if sm.len() < prefix {
        return Err(AdapterError::WrongLength);
    }
    let length = usize::from(u16::from_be_bytes([sm[0], sm[1]]));
    if sm.len() != prefix + length {
        return Err(AdapterError::WrongLength);
    }
    if length < 2 {
        return Err(AdapterError::EmptySignature);
    }
    if &sm[2 + NONCE_BYTES..prefix] != message {
        return Err(AdapterError::MessageMismatch);
    }
    if sm[prefix] != ATTACHED_HEADER {
        return Err(AdapterError::WrongHeader(sm[prefix]));
    }
    let compressed = &sm[prefix + 1..];
    if compressed.len() > MAX_COMPRESSED_BYTES {
        return Err(AdapterError::TooLongForPaddedForm(compressed.len()));
    }

    let mut out = Vec::with_capacity(SIGNATURE_BYTES);
    out.push(PADDED_HEADER);
    out.extend_from_slice(&sm[2..2 + NONCE_BYTES]);
    out.extend_from_slice(compressed);
    out.resize(SIGNATURE_BYTES, 0);
    Ok(out)
}

pub struct Entry {
    pub count: usize,
    pub seed: Vec<u8>,
    pub message: Vec<u8>,
    /// Empty when parsed from a `.req` file.
    pub public_key: Vec<u8>,
    pub private_key: Vec<u8>,
    pub signed_message: Vec<u8>,
}

/// Parse a `.req` or `.rsp` file. Declared lengths must match the bytes.
pub fn parse(text: &str) -> Vec<Entry> {
    let mut entries: Vec<Entry> = Vec::new();
    let mut declared: Vec<(usize, Option<usize>)> = Vec::new();
    for line in text.lines().map(str::trim) {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let (name, value) = line.split_once('=').expect("KAT line is not name = value");
        let (name, value) = (name.trim(), value.trim());
        if name == "count" {
            entries.push(Entry {
                count: value.parse().expect("count"),
                seed: Vec::new(),
                message: Vec::new(),
                public_key: Vec::new(),
                private_key: Vec::new(),
                signed_message: Vec::new(),
            });
            declared.push((0, None));
            continue;
        }
        let entry = entries.last_mut().expect("field before the first count");
        let lengths = declared.last_mut().expect("field before the first count");
        match name {
            "seed" => entry.seed = hex::decode(value),
            "mlen" => lengths.0 = value.parse().expect("mlen"),
            "msg" => entry.message = hex::decode(value),
            "pk" => entry.public_key = hex::decode(value),
            "sk" => entry.private_key = hex::decode(value),
            "smlen" if value.is_empty() => {}
            "smlen" => lengths.1 = Some(value.parse().expect("smlen")),
            "sm" => entry.signed_message = hex::decode(value),
            other => panic!("unknown KAT field `{other}`"),
        }
    }
    for (entry, (mlen, smlen)) in entries.iter().zip(declared) {
        assert_eq!(entry.message.len(), mlen, "entry {}: mlen", entry.count);
        if let Some(smlen) = smlen {
            assert_eq!(
                entry.signed_message.len(),
                smlen,
                "entry {}: smlen",
                entry.count
            );
        }
    }
    entries
}
