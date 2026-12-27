#!/usr/bin/env node
/**
 * Merges the partial results into report.json and report.md (S4-16) and enforces the
 * zero-case guard (S4-17).
 *
 *   node scripts/conformance-report.mjs [--partial <dir>] [--out <dir>] [--native <target>]
 *                                       [--failed-steps <JSON array of step messages>]
 *
 * --failed-steps comes from run-conformance.mjs. Each entry is a problem, so a run in which
 * any step failed can never be reported as PASS.
 *
 * EXPECTED is written here on purpose. Deriving it from the results would let a suite that
 * never ran pass unseen.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ADR = resolve(packageRoot, "../../docs/adr/0009-test-vector-inventory.md");
const WASM = "wasm-chromium";
const FOUNDRY = "foundry-evm";

const FALCON = "falcon-512";
const ML_DSA = ["ml-dsa-44", "ml-dsa-65"];
const ML_KEM = ["ml-kem-768", "ml-kem-1024"];
const SLH_DSA = "slh-dsa-sha2-128s";
const ALL = [FALCON, ...ML_DSA, SLH_DSA, ...ML_KEM];

const SOURCES = {
  A: "NIST ACVP",
  B: "NIST Round 3 KAT",
  C: "PQClean NIST-KAT hash (build check, not standards conformance; ADR 0032)",
  D: "Differential oracle: verify results and decapsulated secrets only (ADR 0032)",
  E: "Project golden vectors (consumers agree; not standards conformance)",
  G: "Cross-runtime",
};

/** Every (source, algorithm, operation, target) that must have run at least one case. */
export function expectedRows(native) {
  const rows = [];
  const add = (source, algorithms, operations, target) => {
    for (const algorithm of algorithms) {
      for (const operation of operations) rows.push({ source, algorithm, operation, target });
    }
  };
  add("A", [...ML_DSA, SLH_DSA], ["keyGen", "sigGen", "sigVer"], native);
  add(
    "A",
    ML_KEM,
    ["keyGen", "encapsulation", "decapsulation", "encapsulationKeyCheck", "decapsulationKeyCheck"],
    native,
  );
  add("B", [FALCON], ["keyGen", "sigGen", "sigVer"], native);
  add("C", [FALCON, ...ML_DSA, ...ML_KEM], ["nistkat"], native);
  add("D", [FALCON, ...ML_DSA], ["oracle-verdict"], native);
  add("D", ML_KEM, ["oracle-secret"], native);
  add("E", ALL, ["golden-rust", "golden-node-addon"], native);
  add("E", ALL, ["golden-wasm"], WASM);
  add("E", [FALCON], ["golden-foundry"], FOUNDRY);
  for (const [source, algorithms] of [
    ["A", [...ML_DSA, SLH_DSA, ...ML_KEM]],
    ["B", [FALCON]],
    ["E", ALL],
  ]) {
    add("G", algorithms, [`native-to-wasm (${source})`], WASM);
    add("G", algorithms, [`wasm-to-native (${source})`], native);
  }
  return rows;
}

const keyOf = (row) => [row.source, row.algorithm, row.operation, row.target].join(" / ");

/** Every reason this run is not a pass. Empty means it is. */
export function problems(rows, expected) {
  const found = [];
  const executed = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (![row.pass, row.fail, row.skip].every((n) => Number.isInteger(n) && n >= 0)) {
      found.push(`${key}: malformed counts`);
      continue;
    }
    if (executed.has(key)) found.push(`${key}: reported twice`);
    executed.set(key, row.pass + row.fail);
    if (row.fail > 0) found.push(`${key}: ${row.fail} failed`);
  }
  for (const row of expected) {
    const key = keyOf(row);
    if (!executed.has(key)) found.push(`${key}: no result`);
    else if (executed.get(key) === 0) found.push(`${key}: zero cases executed`);
  }
  return found;
}

/** The ADR 0009 evidence table, copied verbatim from the record itself. */
export function evidenceTable(adr) {
  const lines = adr.split(/\r?\n/);
  const start = lines.findIndex((line) => /^\| Primitive\s+\| Standards evidence/.test(line));
  if (start === -1) throw new Error("ADR 0009 has no evidence-grade table");
  let end = start;
  while (lines[end]?.startsWith("|")) end += 1;
  const table = lines.slice(start, end).join("\n");
  if (!/`falcon-512`.*KAT only — no CAVP exists/.test(table)) {
    throw new Error("ADR 0009 no longer grades Falcon as KAT only");
  }
  return table;
}

function markdown({ status, native, rows, skippedGroups, found }, table) {
  const line = (cells) => `| ${cells.join(" | ")} |`;
  const notes = rows.flatMap((row) =>
    row.notes.map((note) => `- ${row.source}, \`${row.algorithm}\`, ${row.operation}: ${note}`),
  );
  const skippedCases = skippedGroups.reduce((sum, group) => sum + group.cases, 0);
  return [
    "# pq-core conformance report",
    "",
    `**Result: ${status}.** Native target: \`${native}\`.`,
    "",
    "We execute the published ACVP vector sets. **No CAVP or CMVP certificate is claimed or implied.**",
    "",
    "## Evidence grade per primitive (ADR 0009)",
    "",
    table,
    "",
    ...(found.length > 0 ? ["## Problems", "", ...found.map((item) => `- ${item}`), ""] : []),
    "## Sources",
    "",
    ...Object.entries(SOURCES).map(([id, name]) => `- **${id}** — ${name}`),
    "",
    "`slh-dsa-sha2-128s` has no differential oracle: no `pqcrypto-*` crate in Source D provides it.",
    "",
    "## Results",
    "",
    line([
      "Source",
      "Algorithm",
      "Operation",
      "Target",
      "Pass",
      "Fail",
      "Skip",
      "Version",
      "Implementation",
    ]),
    line(["---", "---", "---", "---", "--:", "--:", "--:", "---", "---"]),
    ...rows.map((row) =>
      line([
        row.source,
        `\`${row.algorithm}\``,
        row.operation,
        row.target,
        row.pass,
        row.fail,
        row.skip,
        row.sourceVersion,
        row.implementation,
      ]),
    ),
    "",
    "## Skipped",
    "",
    `${skippedGroups.length} ACVP groups (${skippedCases} cases) use parameter sets outside ADR 0002; report.json lists them.`,
    "Skips inside our own parameter sets, and the context-string counts:",
    "",
    ...notes,
    "",
  ].join("\n");
}

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}

/** The runner's failed steps, as problems. Anything but an array of strings is refused. */
export function failedStepProblems(text) {
  const steps = JSON.parse(text);
  if (!Array.isArray(steps) || !steps.every((step) => typeof step === "string")) {
    throw new Error("--failed-steps must be a JSON array of strings");
  }
  return steps.map((step) => `step failed: ${step}`);
}

async function main() {
  const out = resolve(option("--out", join(packageRoot, "reports", "conformance")));
  const partial = resolve(option("--partial", join(out, "partial")));
  const platform = process.platform === "win32" ? "windows" : process.platform;
  const native = option("--native", `native-${platform}`);

  const names = (await readdir(partial).catch(() => [])).filter((name) => name.endsWith(".json"));
  const documents = await Promise.all(
    names.sort().map(async (name) => JSON.parse(await readFile(join(partial, name), "utf8"))),
  );
  const rows = documents
    .flatMap((document) => document.rows)
    .sort((a, b) => keyOf(a).localeCompare(keyOf(b), "en"));
  const skippedGroups = documents.flatMap((document) => document.skippedGroups);
  const found = [
    ...failedStepProblems(option("--failed-steps", "[]")),
    ...problems(rows, expectedRows(native)),
  ];
  const status = found.length === 0 ? "PASS" : "FAIL";
  const report = { status, native, rows, skippedGroups, found };

  await mkdir(out, { recursive: true });
  await writeFile(join(out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(
    join(out, "report.md"),
    markdown(report, evidenceTable(await readFile(ADR, "utf8"))),
  );
  const total = (field) => rows.reduce((sum, row) => sum + row[field], 0);
  console.log(
    `${status}: ${rows.length} rows, ${total("pass")} pass, ${total("fail")} fail, ${total("skip")} skip`,
  );
  for (const item of found) console.error(`FAIL ${item}`);
  if (found.length > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
