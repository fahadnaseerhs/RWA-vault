use std::fmt::Write as _;

pub fn decode(text: &str) -> Vec<u8> {
    assert!(text.len() % 2 == 0, "odd-length hex field");
    (0..text.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&text[i..i + 2], 16).expect("invalid hex"))
        .collect()
}

pub fn encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        let _ = write!(out, "{byte:02x}");
    }
    out
}

pub fn encode_upper(bytes: &[u8]) -> String {
    encode(bytes).to_uppercase()
}
