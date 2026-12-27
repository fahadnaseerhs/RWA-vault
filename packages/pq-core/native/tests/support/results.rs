//! Per-runner result rows. `scripts/conformance-report.mjs` merges them.

use super::package_root;
use serde_json::{json, Value};

/// SLH-DSA is not vendored C; its rows name the crate instead of a commit.
const SLH_DSA_IMPLEMENTATION: &str = "slh-dsa 0.1.0 (crates.io)";

pub fn target() -> String {
    format!("native-{}", std::env::consts::OS)
}

fn implementation(algorithm: &str) -> String {
    if algorithm.starts_with("slh-dsa") {
        return SLH_DSA_IMPLEMENTATION.to_string();
    }
    let plan = std::fs::read_to_string(package_root().join("native/pqclean-source-plan.txt"))
        .expect("pqclean-source-plan.txt");
    let commit = plan
        .lines()
        .find_map(|line| line.strip_prefix("commit|"))
        .expect("source plan names a commit");
    format!("PQClean {commit}")
}

fn source_version(source: &str) -> String {
    match source {
        "E" => return "vectors/project/v1".to_string(),
        "G" => return "live signatures over Sources A, B and E".to_string(),
        _ => {}
    }
    let manifest: Value = serde_json::from_str(
        &std::fs::read_to_string(package_root().join("vectors/manifest.json"))
            .expect("vectors/manifest.json"),
    )
    .expect("manifest JSON");
    manifest["sources"][source]["pinnedVersion"]
        .as_str()
        .expect("pinnedVersion")
        .to_string()
}

pub struct Row {
    source: &'static str,
    algorithm: String,
    operation: String,
    pass: usize,
    skip: usize,
    failures: Vec<String>,
    notes: Vec<String>,
}

impl Row {
    pub fn new(source: &'static str, algorithm: &str, operation: &str) -> Self {
        Self {
            source,
            algorithm: algorithm.to_string(),
            operation: operation.to_string(),
            pass: 0,
            skip: 0,
            failures: Vec::new(),
            notes: Vec::new(),
        }
    }

    pub fn record(&mut self, id: &str, outcome: Result<(), String>) {
        match outcome {
            Ok(()) => self.pass += 1,
            Err(reason) => self.failures.push(format!("{id}: {reason}")),
        }
    }

    /// A case that belongs to this row but has no M1 API. Always reported.
    pub fn skip(&mut self, count: usize, reason: String) {
        self.skip += count;
        self.notes.push(format!("skipped {count}: {reason}"));
    }

    pub fn note(&mut self, note: String) {
        self.notes.push(note);
    }
}

/// Write the rows, print them, then fail on any failure or on an empty row.
pub fn finish(runner: &str, rows: Vec<Row>, skipped_groups: Vec<Value>) {
    let target = target();
    let json_rows: Vec<Value> = rows
        .iter()
        .map(|row| {
            json!({
                "source": row.source,
                "sourceVersion": source_version(row.source),
                "implementation": implementation(&row.algorithm),
                "algorithm": row.algorithm,
                "operation": row.operation,
                "target": target,
                "pass": row.pass,
                "fail": row.failures.len(),
                "skip": row.skip,
                "notes": row.notes,
                "failures": row.failures,
            })
        })
        .collect();
    let directory = package_root().join("reports/conformance/partial");
    std::fs::create_dir_all(&directory).expect("create the partial-results directory");
    let document = json!({
        "runner": runner,
        "target": target,
        "rows": json_rows,
        "skippedGroups": skipped_groups,
    });
    std::fs::write(
        directory.join(format!("{runner}.{target}.json")),
        serde_json::to_string_pretty(&document).expect("serialise results") + "\n",
    )
    .expect("write the partial result");

    let mut problems = Vec::new();
    for row in &rows {
        println!(
            "{} {:<18} {:<14} pass={} fail={} skip={}",
            row.source,
            row.algorithm,
            row.operation,
            row.pass,
            row.failures.len(),
            row.skip
        );
        problems.extend(row.failures.iter().cloned());
        if row.pass + row.failures.len() == 0 {
            problems.push(format!(
                "{} {}: zero cases ran",
                row.algorithm, row.operation
            ));
        }
    }
    assert!(problems.is_empty(), "{runner}:\n{}", problems.join("\n"));
}

/// `Ok` when equal; otherwise names the first differing byte, never the bytes.
pub fn same(label: &str, actual: &[u8], expected: &[u8]) -> Result<(), String> {
    if actual == expected {
        return Ok(());
    }
    if actual.len() != expected.len() {
        return Err(format!(
            "{label}: length {} != expected {}",
            actual.len(),
            expected.len()
        ));
    }
    let at = actual.iter().zip(expected).position(|(a, b)| a != b);
    Err(format!("{label}: differs from byte {}", at.unwrap_or(0)))
}
