/**
 * S4-12: the project golden vectors (Source E) through the native addon.
 *
 * The addon has no deterministic hooks by design (ADR 0007), so it verifies and
 * decapsulates; byte-for-byte regeneration is the Rust suite's job. The executed
 * count must equal the committed index, so a dropped case fails.
 */

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { PQ_KEM_ALGORITHMS, PQ_SIGNATURE_ALGORITHMS, createNativeAdapter } from "../index.js";
import type { PqCoreApi, PqKemAlgorithm, PqSignatureAlgorithm } from "../index.js";

interface SignatureCase {
  id: string;
  publicKey: string;
  message: string;
  signature: string;
  valid: boolean;
}

interface KemCase {
  id: string;
  privateKey: string;
  ciphertext: string;
  sharedSecret: string;
}

interface GoldenFile<Case> {
  algorithm: string;
  caseCount: number;
  cases: Case[];
}

interface GoldenIndex {
  caseCount: number;
  files: { file: string; algorithm: string; caseCount: number }[];
}

const PACKAGE_ROOT = new URL("../../", import.meta.url);
const GOLDEN = new URL("vectors/project/v1/", PACKAGE_ROOT);
const TARGET = `native-${process.platform === "win32" ? "windows" : process.platform}`;

const read = (name: string): string => readFileSync(new URL(name, GOLDEN), "utf8");
const bytes = (hex: string): Uint8Array => new Uint8Array(Buffer.from(hex, "hex"));

const index = JSON.parse(read("index.json")) as GoldenIndex;

function load<Case>(algorithm: string): Case[] {
  const file = JSON.parse(read(`${algorithm}.json`)) as GoldenFile<Case>;
  const listed = index.files.find((entry) => entry.algorithm === algorithm);
  assert.equal(file.algorithm, algorithm);
  assert.equal(file.cases.length, file.caseCount);
  assert.equal(file.cases.length, listed?.caseCount);
  return file.cases;
}

describe("S4-12 golden vectors (native addon)", () => {
  let native: PqCoreApi;
  const executed = new Map<string, number>();
  const failed = new Map<string, string[]>();

  const record = (algorithm: string, id: string, ok: boolean): void => {
    executed.set(algorithm, (executed.get(algorithm) ?? 0) + 1);
    if (!ok) failed.set(algorithm, [...(failed.get(algorithm) ?? []), id]);
  };

  before(async () => {
    native = createNativeAdapter();
    await native.init();
  });

  it("files match SHA256SUMS", () => {
    const lines = read("SHA256SUMS").trimEnd().split("\n");
    assert.equal(lines.length, index.files.length + 1);
    for (const line of lines) {
      const [digest, name] = line.split("  ");
      assert.equal(createHash("sha256").update(read(name)).digest("hex"), digest, name);
    }
  });

  for (const algorithm of PQ_SIGNATURE_ALGORITHMS as readonly PqSignatureAlgorithm[]) {
    it(`${algorithm}: every verdict`, async () => {
      for (const c of load<SignatureCase>(algorithm)) {
        const verdict = await native.verify(
          algorithm,
          bytes(c.publicKey),
          bytes(c.message),
          bytes(c.signature),
        );
        record(algorithm, c.id, verdict === c.valid);
      }
      assert.deepEqual(failed.get(algorithm) ?? [], []);
    });
  }

  for (const algorithm of PQ_KEM_ALGORITHMS as readonly PqKemAlgorithm[]) {
    it(`${algorithm}: every shared secret`, async () => {
      for (const c of load<KemCase>(algorithm)) {
        const secret = await native.decapsulate(
          algorithm,
          bytes(c.privateKey),
          bytes(c.ciphertext),
        );
        record(algorithm, c.id, Buffer.from(secret).toString("hex") === c.sharedSecret);
      }
      assert.deepEqual(failed.get(algorithm) ?? [], []);
    });
  }

  it("executed count equals the committed index", () => {
    const total = [...executed.values()].reduce((sum, count) => sum + count, 0);
    assert.equal(total, index.caseCount);
  });

  after(() => {
    const rows = index.files.map(({ algorithm }) => {
      const failures = failed.get(algorithm) ?? [];
      return {
        source: "E",
        sourceVersion: "vectors/project/v1",
        implementation: "napi addon over the native build",
        algorithm,
        operation: "golden-node-addon",
        target: TARGET,
        pass: (executed.get(algorithm) ?? 0) - failures.length,
        fail: failures.length,
        skip: 0,
        notes: [],
        failures,
      };
    });
    const directory = new URL("reports/conformance/partial/", PACKAGE_ROOT);
    mkdirSync(fileURLToPath(directory), { recursive: true });
    const document = { runner: "golden-node", target: TARGET, rows, skippedGroups: [] };
    writeFileSync(
      new URL(`golden-node.${TARGET}.json`, directory),
      `${JSON.stringify(document, null, 2)}\n`,
    );
  });
});
