//! Differential oracle: the same upstream PQClean, packaged independently.
//!
//! Two modes, which together give a two-way check against our vendored build:
//!
//!   generate            emit vectors produced by this build, on stdout
//!   verify [--report <json>] <file>...
//!                       consume vectors produced by the native crate and
//!                       check them with this build; exit non-zero on any
//!                       disagreement. `--report` also writes the per-scheme
//!                       counts for the conformance report (Source D)
//!
//! Record format is one line per vector, no dependencies needed to parse it:
//!
//!   <scheme>|key=hex|key=hex|...
//!
//! Signature schemes carry `pk`, `msg`, `sig`, and optionally `ctx` (the FIPS 204
//! context string) and `expect` (`01` or `00`: the native build's verdict, valid
//! when absent). What must agree is the verdict, so a rejection is a comparison
//! too. KEMs carry `sk`, `ct`, `ss` — the shared secret is what both sides must
//! agree on, including the implicit-rejection secret.

use std::collections::BTreeMap;
use std::io::Read;
use std::process::ExitCode;

use pqcrypto_traits::kem::{Ciphertext as _, PublicKey as _, SecretKey as _, SharedSecret as _};
use pqcrypto_traits::sign::{DetachedSignature as _, PublicKey as _};

const MESSAGE: &[u8] = b"RWA-Vault differential oracle vector";

fn to_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

fn from_hex(text: &str) -> Result<Vec<u8>, String> {
    if text.len() % 2 != 0 {
        return Err(format!("odd-length hex field ({} chars)", text.len()));
    }
    (0..text.len())
        .step_by(2)
        .map(|i| {
            u8::from_str_radix(&text[i..i + 2], 16)
                .map_err(|_| format!("bad hex at byte {}", i / 2))
        })
        .collect()
}

/// One vector: a scheme tag and its named hex fields.
struct Record {
    scheme: String,
    fields: Vec<(String, Vec<u8>)>,
}

impl Record {
    fn parse(line: &str) -> Result<Self, String> {
        let mut parts = line.split('|');
        let scheme = parts.next().ok_or("empty record")?.trim().to_string();
        if scheme.is_empty() {
            return Err("record has no scheme tag".into());
        }
        let mut fields = Vec::new();
        for part in parts {
            let (name, value) = part
                .split_once('=')
                .ok_or_else(|| format!("field is not name=value: {part}"))?;
            fields.push((name.trim().to_string(), from_hex(value.trim())?));
        }
        Ok(Record { scheme, fields })
    }

    fn expected_verdict(&self) -> Result<bool, String> {
        match self.get("expect") {
            Err(_) | Ok([1]) => Ok(true),
            Ok([0]) => Ok(false),
            Ok(_) => Err("`expect` must be 00 or 01".into()),
        }
    }

    fn get(&self, name: &str) -> Result<&[u8], String> {
        self.fields
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_slice())
            .ok_or_else(|| format!("{} record is missing field `{name}`", self.scheme))
    }
}

fn render(scheme: &str, fields: &[(&str, &[u8])]) -> String {
    let mut line = String::from(scheme);
    for (name, value) in fields {
        line.push('|');
        line.push_str(name);
        line.push('=');
        line.push_str(&to_hex(value));
    }
    line
}

/// Emit one signature and one KEM vector per scheme.
macro_rules! generate_sign {
    ($out:expr, $tag:literal, $module:path) => {{
        use $module as scheme;
        let (pk, sk) = scheme::keypair();
        let sig = scheme::detached_sign(MESSAGE, &sk);
        $out.push(render(
            $tag,
            &[
                ("pk", pk.as_bytes()),
                ("msg", MESSAGE),
                ("sig", sig.as_bytes()),
            ],
        ));
    }};
}

macro_rules! generate_kem {
    ($out:expr, $tag:literal, $module:path) => {{
        use $module as scheme;
        let (pk, sk) = scheme::keypair();
        let (ss, ct) = scheme::encapsulate(&pk);
        $out.push(render(
            $tag,
            &[
                ("pk", pk.as_bytes()),
                ("sk", sk.as_bytes()),
                ("ct", ct.as_bytes()),
                ("ss", ss.as_bytes()),
            ],
        ));
    }};
}

fn generate() -> Vec<String> {
    let mut out = Vec::new();
    generate_sign!(out, "falcon-padded-512", pqcrypto_falcon::falconpadded512);
    generate_sign!(out, "ml-dsa-44", pqcrypto_mldsa::mldsa44);
    generate_sign!(out, "ml-dsa-65", pqcrypto_mldsa::mldsa65);
    generate_kem!(out, "ml-kem-768", pqcrypto_mlkem::mlkem768);
    generate_kem!(out, "ml-kem-1024", pqcrypto_mlkem::mlkem1024);
    out
}

macro_rules! verify_sign {
    ($record:expr, $module:path, $check:expr) => {{
        use $module as scheme;
        let pk = scheme::PublicKey::from_bytes($record.get("pk")?)
            .map_err(|error| format!("public key rejected by the oracle: {error}"))?;
        let sig = scheme::DetachedSignature::from_bytes($record.get("sig")?)
            .map_err(|error| format!("signature rejected by the oracle: {error}"))?;
        let accepted: bool = $check(&sig, $record.get("msg")?, &pk);
        let expected = $record.expected_verdict()?;
        if accepted != expected {
            return Err(format!(
                "verdict disagrees: native build says {expected}, the oracle says {accepted}"
            ));
        }
    }};
}

macro_rules! verify_mldsa {
    ($record:expr, $module:path) => {{
        use $module as mldsa;
        let context = $record.get("ctx").unwrap_or(&[]);
        verify_sign!($record, $module, |sig: &_, msg: &[u8], pk: &_| {
            mldsa::verify_detached_signature_ctx(sig, msg, context, pk).is_ok()
        })
    }};
}

macro_rules! verify_kem {
    ($record:expr, $module:path) => {{
        use $module as scheme;
        let sk = scheme::SecretKey::from_bytes($record.get("sk")?)
            .map_err(|error| format!("secret key rejected by the oracle: {error}"))?;
        let ct = scheme::Ciphertext::from_bytes($record.get("ct")?)
            .map_err(|error| format!("ciphertext rejected by the oracle: {error}"))?;
        let ss = scheme::decapsulate(&ct, &sk);
        if ss.as_bytes() != $record.get("ss")? {
            return Err("shared secret disagrees with the oracle's decapsulation".into());
        }
    }};
}

fn verify_record(record: &Record) -> Result<(), String> {
    match record.scheme.as_str() {
        "falcon-padded-512" | "falcon-512" => {
            use pqcrypto_falcon::falconpadded512 as falcon;
            if record.get("ctx").is_ok_and(|context| !context.is_empty()) {
                return Err("Falcon has no context string".into());
            }
            verify_sign!(
                record,
                pqcrypto_falcon::falconpadded512,
                |sig: &_, msg: &[u8], pk: &_| falcon::verify_detached_signature(sig, msg, pk)
                    .is_ok()
            )
        }
        "ml-dsa-44" => verify_mldsa!(record, pqcrypto_mldsa::mldsa44),
        "ml-dsa-65" => verify_mldsa!(record, pqcrypto_mldsa::mldsa65),
        "ml-kem-768" => verify_kem!(record, pqcrypto_mlkem::mlkem768),
        "ml-kem-1024" => verify_kem!(record, pqcrypto_mlkem::mlkem1024),
        other => return Err(format!("unknown scheme tag: {other}")),
    }
    Ok(())
}

/// Pass and fail counts for one scheme.
#[derive(Default)]
struct Tally {
    pass: usize,
    failures: Vec<String>,
}

/// Rows in the shape `scripts/conformance-report.mjs` merges. Every string here is
/// ours and needs no JSON escaping; failure text is printed, not embedded.
fn report(tallies: &BTreeMap<String, Tally>) -> String {
    let target = format!("native-{}", std::env::consts::OS);
    let rows: Vec<String> = tallies
        .iter()
        .map(|(algorithm, tally)| {
            let operation = if algorithm.starts_with("ml-kem") {
                "oracle-secret"
            } else {
                "oracle-verdict"
            };
            format!(
                concat!(
                    "    {{\"source\": \"D\", ",
                    "\"sourceVersion\": \"pqcrypto-falcon 0.4.1, pqcrypto-mldsa 0.1.2, pqcrypto-mlkem 0.1.1\", ",
                    "\"implementation\": \"native build against pqcrypto-*, separate process\", ",
                    "\"algorithm\": \"{}\", \"operation\": \"{}\", \"target\": \"{}\", ",
                    "\"pass\": {}, \"fail\": {}, \"skip\": 0, \"notes\": [], \"failures\": []}}"
                ),
                algorithm,
                operation,
                target,
                tally.pass,
                tally.failures.len()
            )
        })
        .collect();
    format!(
        "{{\n  \"runner\": \"oracle\",\n  \"target\": \"{target}\",\n  \"rows\": [\n{}\n  ],\n  \"skippedGroups\": []\n}}\n",
        rows.join(",\n")
    )
}

fn verify(args: &[String]) -> ExitCode {
    let (report_path, sources) = match args {
        [flag, path, rest @ ..] if flag == "--report" => (Some(path), rest),
        rest => (None, rest),
    };
    let stdin = ["-".to_string()];
    let sources = if sources.is_empty() {
        &stdin[..]
    } else {
        sources
    };

    let mut tallies: BTreeMap<String, Tally> = BTreeMap::new();
    let mut problems = Vec::new();
    for source in sources {
        let mut text = String::new();
        let read = if source == "-" {
            std::io::stdin().read_to_string(&mut text).map(|_| ())
        } else {
            std::fs::read_to_string(source).map(|content| text = content)
        };
        if let Err(error) = read {
            eprintln!("pq-oracle: cannot read {source}: {error}");
            return ExitCode::FAILURE;
        }
        let mut records = 0;
        for (number, line) in text.lines().enumerate() {
            let line = line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            records += 1;
            let at = format!("{source} line {}", number + 1);
            match Record::parse(line) {
                Ok(record) => {
                    // `falcon-padded-512` is PQClean's name for our `falcon-512`.
                    let algorithm = record.scheme.replace("falcon-padded-512", "falcon-512");
                    let tally = tallies.entry(algorithm).or_default();
                    match verify_record(&record) {
                        Ok(()) => tally.pass += 1,
                        Err(error) => tally
                            .failures
                            .push(format!("{at}: {}: {error}", record.scheme)),
                    }
                }
                Err(error) => problems.push(format!("{at}: {error}")),
            }
        }
        if records == 0 {
            problems.push(format!("{source}: no vectors found"));
        }
    }

    if let Some(path) = report_path {
        if let Err(error) = std::fs::write(path, report(&tallies)) {
            eprintln!("pq-oracle: cannot write {path}: {error}");
            return ExitCode::FAILURE;
        }
    }
    let mut checked = 0;
    for (scheme, tally) in &tallies {
        checked += tally.pass;
        println!(
            "{scheme}: {} agree, {} disagree",
            tally.pass,
            tally.failures.len()
        );
        problems.extend(tally.failures.iter().cloned());
    }
    for failure in &problems {
        eprintln!("FAIL {failure}");
    }
    if problems.is_empty() {
        println!("pq-oracle: {checked} vectors agree with the independent build");
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("generate") => {
            println!("# Differential oracle vectors from independently packaged PQClean.");
            println!("# Regenerate with: cargo run --manifest-path oracle/Cargo.toml -- generate");
            for line in generate() {
                println!("{line}");
            }
            ExitCode::SUCCESS
        }
        Some("verify") => verify(&args[1..]),
        _ => {
            eprintln!("usage: pq-oracle generate | pq-oracle verify [--report <json>] <file|->...");
            ExitCode::FAILURE
        }
    }
}
