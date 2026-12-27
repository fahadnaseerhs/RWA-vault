#!/usr/bin/env node
/**
 * Runs the whole T4 conformance suite and writes reports/conformance/ (`test:conformance`).
 *
 * Needs, already built: the addon (`pnpm pq:addon`), the WASM package (pkg/) and dist/.
 * Every old partial result is removed first, so a suite that does not run is missing from
 * the report, and the report fails.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const native = join(packageRoot, "native");
const contracts = resolve(packageRoot, "../../contracts");
const reports = join(packageRoot, "reports", "conformance");
const partial = join(reports, "partial");
const differential = join(native, "target", "differential");
const artifacts = join(packageRoot, "browser-tests", "artifacts");

// ADR 0007: the acknowledged override. Its own target directory keeps `kat` objects out of
// target/release, which holds the artefacts that ship and that the symbol scan reads.
const katEnvironment = {
  CARGO_TARGET_DIR: join(native, "target", "conformance"),
  RUSTFLAGS: "-C debug-assertions=on",
};
const kat = ["--locked", "--release", "--features", "kat"];

// Every step that exited non-zero. The report step receives this list, so report.md can
// never say PASS for a run in which a step failed (Debugger finding 2, 2026-12-27).
const failedSteps = [];

/** Run one command. Output is held and printed whole, because steps run side by side. */
function run(label, command, args, { cwd = packageRoot, env = {}, quiet = false } = {}) {
  return new Promise((done, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
      if (!quiet) output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => (output += chunk));
    child.once("error", reject);
    child.once("close", (code) => {
      console.log(`\n=== ${label}\n${output}`);
      if (code === 0) done(stdout);
      else reject(new Error(`${label}: exit ${code}`));
    });
  });
}

/** Forge cannot write into this package, so its case count comes from the test's own log (`-vv` puts logs in the JSON). */
async function foundry() {
  const output = await run(
    "Foundry reads the Falcon golden vectors (S4-14)",
    "forge",
    ["test", "--match-path", "test/anchoring/FalconGoldenVectors.t.sol", "--json", "-vv"],
    { cwd: contracts, quiet: true },
  );
  const suites = Object.values(JSON.parse(output.slice(output.indexOf("{"))));
  const tests = suites.flatMap((suite) => Object.values(suite.test_results));
  const logs = tests.flatMap((test) => test.decoded_logs ?? []);
  const cases = Number(/falcon-golden-cases: (\d+)/.exec(logs.join("\n"))?.[1] ?? 0);
  const passed = tests.length === 2 && tests.every((test) => test.status === "Success");
  const target = "foundry-evm";
  const row = {
    source: "E",
    sourceVersion: "vectors/project/v1",
    implementation: "structure only; signature verification is S6-04",
    algorithm: "falcon-512",
    operation: "golden-foundry",
    target,
    pass: passed ? cases : 0,
    fail: passed ? 0 : 1,
    skip: 0,
    notes: [
      "count, lengths, header bytes and file hash; not evidence that on-chain verification works (S6-04)",
    ],
    failures: [],
  };
  await writeFile(
    join(partial, `foundry.${target}.json`),
    `${JSON.stringify({ runner: "foundry", target, rows: [row], skippedGroups: [] }, null, 2)}\n`,
  );
}

for (const [path, hint] of [
  ["pq-core.node", "pnpm pq:addon"],
  ["pkg/rwa_vault_pq_core_bg.wasm", "pnpm pq:wasm"],
  ["dist/__tests__/golden.test.js", "pnpm --filter @rwa-vault/pq-core build"],
]) {
  if (!existsSync(join(packageRoot, path))) throw new Error(`${path} is missing; run ${hint}`);
}
await rm(reports, { recursive: true, force: true });
await mkdir(partial, { recursive: true });
for (const name of await readdir(differential).catch(() => [])) {
  // native-vectors.txt too: a copy left from an earlier run must not count as fresh oracle
  // input (Debugger finding 4, 2026-12-27).
  if (name.startsWith("cases-") || name === "native-vectors.txt") {
    await rm(join(differential, name));
  }
}

const node = process.execPath;
const platform = process.platform === "win32" ? "windows" : process.platform;
const katRun = { cwd: native, env: katEnvironment };

// --no-fail-fast: one failing test binary must not hide the results of the ones after it
// (Debugger finding 3, 2026-12-27).
const rustSuites = () =>
  run(
    "Rust suites (S4-02 to S4-08, S4-10, S4-11)",
    "cargo",
    ["test", "--no-fail-fast", ...kat],
    katRun,
  );

async function oracle() {
  const files = (await readdir(differential)).filter((name) => name.startsWith("cases-"));
  if (files.length === 0) throw new Error("Differential oracle: the Rust suites left no cases");
  await run(
    "Differential oracle (S4-09)",
    "cargo",
    [
      ...["run", "--locked", "--release", "--manifest-path", "oracle/Cargo.toml", "--"],
      ...["verify", "--report", join(partial, `oracle.native-${platform}.json`)],
      ...files.map((name) => join(differential, name)),
      join(differential, "native-vectors.txt"),
    ],
    { cwd: native },
  );
}

const addon = () =>
  run("Golden vectors, native addon (S4-12)", node, ["--test", "dist/__tests__/golden.test.js"]);

const example = (...args) => ["run", ...kat, "--example", "cross_runtime", "--", ...args];

/** Native emits, the browser checks and answers, native checks the answers. */
async function crossRuntime() {
  await run(
    "Native half of the cross-runtime suite (S4-15)",
    "cargo",
    example("emit", artifacts, "A,B,E"),
    katRun,
  );
  await run("Browser: golden and cross-runtime (S4-13, S4-15)", node, ["browser-tests/run.mjs"]);
  await run(
    "Native checks what the browser produced (S4-15)",
    "cargo",
    example("verify", artifacts),
    katRun,
  );
}

// Stages run in order; the steps inside one are independent. A failure does not stop the
// rest: the report should show every problem at once.
const stages = [
  [() => run("Vectors (S4-01)", node, ["scripts/fetch-vectors.mjs"])],
  [rustSuites, addon, foundry],
  [oracle, crossRuntime],
  // Built when the stage starts, so it holds the failures of every earlier stage.
  [
    () =>
      run("Report (S4-16, S4-17)", node, [
        "scripts/conformance-report.mjs",
        "--failed-steps",
        JSON.stringify(failedSteps),
      ]),
  ],
];
for (const stage of stages) {
  for (const result of await Promise.allSettled(stage.map((step) => step()))) {
    if (result.status === "rejected") {
      process.exitCode = 1;
      failedSteps.push(result.reason.message);
      console.error(`FAIL ${result.reason.message}`);
    }
  }
}
