/** S4-16 and S4-17: the emitter fails on an empty run, a missing suite, and a failure. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { evidenceTable, expectedRows, problems } from "./conformance-report.mjs";

const script = fileURLToPath(new URL("./conformance-report.mjs", import.meta.url));
const adr = readFileSync(
  new URL("../../../docs/adr/0009-test-vector-inventory.md", import.meta.url),
  "utf8",
);
const NATIVE = "native-linux";
const expected = expectedRows(NATIVE);
const full = () =>
  expected.map((row) => ({
    ...row,
    pass: 1,
    fail: 0,
    skip: 0,
    notes: [],
    sourceVersion: "v",
    implementation: "i",
  }));
const root = mkdtempSync(join(tmpdir(), "pq-report-"));
after(() => rmSync(root, { recursive: true, force: true }));

function run(name, documents) {
  const out = join(root, name);
  mkdirSync(join(out, "partial"), { recursive: true });
  documents.forEach((document, index) =>
    writeFileSync(join(out, "partial", `${index}.json`), JSON.stringify(document)),
  );
  const result = spawnSync(process.execPath, [script, "--out", out, "--native", NATIVE], {
    encoding: "utf8",
  });
  return { ...result, markdown: readFileSync(join(out, "report.md"), "utf8") };
}

test("an empty fixture set exits non-zero", () => {
  const result = run("empty", []);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /falcon-512 \/ keyGen \/ native-linux: no result/);
});

test("a complete run passes and carries the ADR table verbatim", () => {
  const result = run("full", [{ rows: full(), skippedGroups: [] }]);
  assert.equal(result.status, 0, result.stderr);
  const table = evidenceTable(adr);
  assert.ok(adr.replaceAll("\r\n", "\n").includes(table));
  assert.ok(result.markdown.includes(table));
  assert.equal(table.split("\n").length, 8);
  assert.match(result.markdown, /No CAVP or CMVP certificate is claimed or implied/);
});

test("each missing, empty or failing row is named", () => {
  for (let index = 0; index < expected.length; index += 1) {
    const missing = full();
    missing.splice(index, 1);
    assert.equal(problems(missing, expected).length, 1);
    assert.match(problems(missing, expected)[0], /no result$/);

    const zero = full();
    zero[index].pass = 0;
    zero[index].skip = 9;
    assert.match(problems(zero, expected)[0], /zero cases executed$/);

    const failing = full();
    failing[index].fail = 1;
    assert.match(problems(failing, expected)[0], /1 failed$/);
  }
});

test("duplicate and malformed rows are rejected", () => {
  const rows = full();
  assert.match(problems([...rows, rows[0]], expected)[0], /reported twice$/);
  rows[0] = { ...rows[0], pass: "1" };
  assert.match(problems(rows, expected)[0], /malformed counts$/);
});

test("all six primitives are expected", () => {
  assert.equal(new Set(expected.map((row) => row.algorithm)).size, 6);
});
