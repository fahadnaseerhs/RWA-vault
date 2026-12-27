/**
 * T8 test suite (`Specs/T8 - Custodian Attestation Portal Spec.md` §6–§8):
 * - Pure slip-book tests (AC-T8-3, AC-T8-4, §6 table, §7 zero/low reserve, rebuild)
 * - Custodian CLI tests (AC-T8-2, AC-T8-3, AC-T8-4, AC-T8-9, AC-T8-10)
 * - `m3:attest` submit/admit tests against a mock JSON-RPC server (AC-T8-6, AC-T8-7, AC-T8-8)
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { keccak256, toHex } from "viem";
import { REPO_ROOT, isMain, signFixtureAttestation } from "../onboard/lib.mjs";
import {
  EXIT,
  ZERO_HASH,
  appendBookEntry,
  bookPath,
  computeFineReserve,
  readAndVerifyBook,
  rebuildBookFromEvents,
  reconcileBookWithChain,
} from "./book.mjs";
import { assertOutsideRepo } from "./engine.mjs";
import {
  CLI,
  ATTEST,
  NOW,
  ASSET,
  ASSET_ID,
  FAKE_REGISTRY,
  FAKE_SOURCE,
  AGENT_PK,
  SUBMITTER_PK,
  addon,
  rpcUrl,
  chainState,
  logRequests,
  resetChain,
  runScript,
  makeTempSetup,
} from "./test-chain.mjs";

// ---------------------------------------------------------------- pure book tests

test("computeFineReserve rounds down, allows zero, fails closed on bad fineness", () => {
  // 1000.000000000000000001 * 9999 / 10000 floors down to 999.9
  assert.equal(computeFineReserve("1000000000000000000001", 9999), 999900000000000000000n);
  assert.equal(computeFineReserve("0", 9999), 0n);
  assert.throws(() => computeFineReserve("1000", 0), /InvalidFineness/);
  assert.throws(() => computeFineReserve("1000", 10001), /InvalidFineness/);
  assert.throws(() => computeFineReserve("1000", undefined), /InvalidFineness/);
  assert.throws(() => computeFineReserve("1000", 999.5), /InvalidFineness/);
  assert.throws(() => computeFineReserve("-1", 9999), /InvalidGrossWeight/);
  assert.throws(() => computeFineReserve("01", 9999), /InvalidGrossWeight/);
  assert.throws(() => computeFineReserve("10.5", 9999), /InvalidGrossWeight/);
  assert.throws(() => computeFineReserve((1n << 256n).toString(), 9999), /InvalidGrossWeight/);
});

test("AC-T8-4: slip book detects edits, deletions, reordering, and broken prevHash", () => {
  const dir = mkdtempSync(resolve(tmpdir(), "qora-book-"));
  try {
    const p = bookPath(dir, ASSET);
    const h1 = "0x" + "aa".repeat(32);
    const h2 = "0x" + "bb".repeat(32);
    appendBookEntry(
      p,
      { seq: 1, reserve: "100", valuationTs: NOW, envelopeHash: h1, status: "signed" },
      ASSET,
    );
    appendBookEntry(
      p,
      { seq: 1, reserve: "100", valuationTs: NOW, envelopeHash: h1, status: "submitted" },
      ASSET,
    );
    appendBookEntry(
      p,
      { seq: 2, reserve: "200", valuationTs: NOW + 60, envelopeHash: h2, status: "signed" },
      ASSET,
    );

    const good = readAndVerifyBook(p, ASSET);
    assert.equal(good.highestSeq, 2);
    assert.equal(good.entries.length, 3);

    const original = readFileSync(p, "utf8");
    const lines = original.trimEnd().split("\n");

    // 1. Edit 1 character on line 1 (reserve 100 -> 101)
    const edited = [lines[0].replace('"100"', '"101"'), lines[1], lines[2]].join("\n") + "\n";
    writeFileSync(p, edited);
    assert.throws(() => readAndVerifyBook(p, ASSET), /BookIntegrityError.*line 2/);

    // 2. Delete line 1
    writeFileSync(p, [lines[1], lines[2]].join("\n") + "\n");
    assert.throws(() => readAndVerifyBook(p, ASSET), /BookIntegrityError.*line 1/);

    // 3. Reorder lines 1 and 2
    writeFileSync(p, [lines[1], lines[0], lines[2]].join("\n") + "\n");
    assert.throws(() => readAndVerifyBook(p, ASSET), /BookIntegrityError.*line 1/);

    // 4. Tamper prevHash on line 3
    const badPrev = lines[2].replace(/"prevHash":"0x[0-9a-f]{64}"/, `"prevHash":"${ZERO_HASH}"`);
    writeFileSync(p, [lines[0], lines[1], badPrev].join("\n") + "\n");
    assert.throws(() => readAndVerifyBook(p, ASSET), /BookIntegrityError.*line 3/);

    // Restore and verify append refuses tampered book
    writeFileSync(p, edited);
    assert.throws(
      () =>
        appendBookEntry(
          p,
          { seq: 3, reserve: "300", valuationTs: NOW + 120, envelopeHash: h2, status: "signed" },
          ASSET,
        ),
      /BookIntegrityError/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("AC-T8-3: reconcileBookWithChain implements all 4 rows of T8 §6 table", () => {
  const dir = mkdtempSync(resolve(tmpdir(), "qora-rec-"));
  try {
    const p = bookPath(dir, ASSET);
    const h1 = "0x" + "11".repeat(32);
    const h2 = "0x" + "22".repeat(32);
    const hOther = "0x" + "99".repeat(32);

    appendBookEntry(
      p,
      { seq: 1, reserve: "100", valuationTs: NOW, envelopeHash: h1, status: "signed" },
      ASSET,
    );

    // Row 1: B == C -> IN_STEP, sign B + 1
    let book = readAndVerifyBook(p, ASSET);
    let r = reconcileBookWithChain(book, {
      sourceSeq: 1,
      sourceEnvelopeHash: h1,
      registrySeq: 1,
    });
    assert.equal(r.status, "IN_STEP");
    assert.equal(r.canSign, true);
    assert.equal(r.nextSeq, 2);

    // Row 4: same seq, different hash -> KEY_INCIDENT (Stop)
    r = reconcileBookWithChain(book, {
      sourceSeq: 1,
      sourceEnvelopeHash: hOther,
      registrySeq: 1,
    });
    assert.equal(r.status, "KEY_INCIDENT");
    assert.equal(r.canSign, false);

    // Row 3: B < C -> BOOK_BEHIND_CHAIN (Stop)
    r = reconcileBookWithChain(book, {
      sourceSeq: 2,
      sourceEnvelopeHash: h2,
      registrySeq: 2,
    });
    assert.equal(r.status, "BOOK_BEHIND_CHAIN");
    assert.equal(r.canSign, false);

    // Row 2a: B > C with unposted slip -> UNPOSTED_SLIP (cannot sign yet)
    appendBookEntry(
      p,
      { seq: 2, reserve: "200", valuationTs: NOW + 60, envelopeHash: h2, status: "signed" },
      ASSET,
    );
    book = readAndVerifyBook(p, ASSET);
    r = reconcileBookWithChain(book, {
      sourceSeq: 1,
      sourceEnvelopeHash: h1,
      registrySeq: 1,
    });
    assert.equal(r.status, "UNPOSTED_SLIP");
    assert.equal(r.canSign, false);
    assert.deepEqual(r.unpostedSeqs, [2]);

    // Row 2b: after voiding seq 2 -> GAP_VOIDED, canSign true, nextSeq is 3 (never reuses 2!)
    appendBookEntry(
      p,
      {
        seq: 2,
        reserve: "200",
        valuationTs: NOW + 60,
        envelopeHash: h2,
        status: "void",
        reason: "bar reweighed",
      },
      ASSET,
    );
    book = readAndVerifyBook(p, ASSET);
    r = reconcileBookWithChain(book, {
      sourceSeq: 1,
      sourceEnvelopeHash: h1,
      registrySeq: 1,
    });
    assert.equal(r.status, "GAP_VOIDED");
    assert.equal(r.canSign, true);
    assert.equal(r.nextSeq, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("rebuildBookFromEvents rebuilds sorted chain and refuses overwrite", () => {
  const dir = mkdtempSync(resolve(tmpdir(), "qora-rebuild-"));
  try {
    const p = bookPath(dir, ASSET);
    const h1 = "0x" + "aa".repeat(32);
    const h2 = "0x" + "bb".repeat(32);
    rebuildBookFromEvents(p, ASSET, [
      { seq: 2n, reserve: 200n, valuationTs: BigInt(NOW + 60), envelopeHash: h2 },
      { seq: 1n, reserve: 100n, valuationTs: BigInt(NOW), envelopeHash: h1 },
    ]);
    const book = readAndVerifyBook(p, ASSET);
    assert.equal(book.highestSeq, 2);
    assert.equal(book.entries[0].seq, 1);
    assert.equal(book.entries[1].seq, 2);
    assert.equal(book.entries[1].status, "submitted");
    assert.throws(
      () =>
        rebuildBookFromEvents(p, ASSET, [
          { seq: 1n, reserve: 100n, valuationTs: BigInt(NOW), envelopeHash: h1 },
        ]),
      /BookAlreadyExists/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- CLI tests

test("AC-T8-2 & AC-T8-9: keygen refuses repo path and overwrite, creates 1952/4032 keys outside repo", async () => {
  const s = makeTempSetup();
  try {
    assert.throws(
      () => assertOutsideRepo(resolve(REPO_ROOT, "contracts/.custodian")),
      /KeyPathInsideRepo/,
    );

    // Inside repo via CLI
    let r = await runScript(CLI, [
      "keygen",
      "--dir",
      resolve(REPO_ROOT, "contracts/.custodian-should-not-exist"),
    ]);
    assert.equal(r.code, EXIT.KEY);
    assert.match(r.stderr, /KeyPathInsideRepo/);
    assert.match(r.stdout.toLowerCase(), /simulated custodian/);

    // Outside repo succeeds
    r = await runScript(CLI, ["keygen", "--dir", s.custDir]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout.toLowerCase(), /simulated custodian/);
    assert.equal(readFileSync(resolve(s.custDir, "custodian.mldsa65.pub")).length, 1952);
    assert.equal(readFileSync(resolve(s.custDir, "custodian.mldsa65.key")).length, 4032);

    // Refuses overwrite
    r = await runScript(CLI, ["keygen", "--dir", s.custDir]);
    assert.equal(r.code, EXIT.KEY);
    assert.match(r.stderr, /KeyAlreadyExists/);
  } finally {
    rmSync(s.root, { recursive: true, force: true });
  }
});

test("AC-T8-2, AC-T8-3, AC-T8-4, §7: sign forbids --seq/--reserve, stops on mismatch/tamper, allows zero & low reserve, confirms stdin", async () => {
  const s = makeTempSetup();
  try {
    resetChain({
      state: 2,
      registrySeq: 0,
      sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 0n, valuationTs: 0n },
      sourceEnvelopeHash: ZERO_HASH,
    });
    let r = await runScript(CLI, ["keygen", "--dir", s.custDir]);
    assert.equal(r.code, 0, r.stderr);
    cpSync(resolve(s.custDir, "custodian.mldsa65.pub"), resolve(s.pubDir, "custodian.mldsa65.pub"));
    cpSync(resolve(s.custDir, "custodian.json"), resolve(s.pubDir, "custodian.json"));

    // Forbids --seq and --reserve (both space and = forms)
    for (const badFlag of [["--seq", "1"], ["--seq=1"], ["--reserve", "100"], ["--reserve=100"]]) {
      r = await runScript(CLI, [
        "sign",
        "--dir",
        s.custDir,
        "--asset",
        ASSET,
        "--gross",
        "1000000000000000000000",
        "--fineness",
        "9999",
        ...badFlag,
        "--deployments",
        s.depPath,
        "--yes",
      ]);
      assert.equal(r.code, EXIT.INPUT);
      assert.match(r.stderr, /FlagForbidden/);
    }

    // Missing fineness refused
    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "1000",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, EXIT.INPUT);
    assert.match(r.stderr, /fineness/);

    // Unknown asset refused (state 0, no book, no lots.json, no --lot-file)
    resetChain({
      state: 0,
      registrySeq: 0,
      sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 0n, valuationTs: 0n },
      sourceEnvelopeHash: ZERO_HASH,
    });
    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      "unknown-lot-999",
      "--gross",
      "1000",
      "--fineness",
      "9999",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, EXIT.INPUT);
    assert.match(r.stderr, /UnknownAsset/);

    // Stdin "no" aborts and writes nothing
    resetChain({
      state: 2,
      registrySeq: 0,
      sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 0n, valuationTs: 0n },
      sourceEnvelopeHash: ZERO_HASH,
    });
    const env1 = resolve(s.custDir, "envelopes", `${ASSET}.seq1.att.json`);
    r = await runScript(
      CLI,
      [
        "sign",
        "--dir",
        s.custDir,
        "--asset",
        ASSET,
        "--gross",
        "1000000000000000000000",
        "--fineness",
        "9999",
        "--deployments",
        s.depPath,
      ],
      {},
      "no\n",
    );
    assert.equal(r.code, EXIT.ABORTED);
    assert.ok(!existsSync(env1));

    // Stdin "yes" signs seq 1 with zero reserve allowed (§7)
    r = await runScript(
      CLI,
      [
        "sign",
        "--dir",
        s.custDir,
        "--asset",
        ASSET,
        "--gross",
        "0",
        "--fineness",
        "9999",
        "--deployments",
        s.depPath,
      ],
      {},
      "yes\n",
    );
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout.toLowerCase(), /simulated custodian/);
    assert.ok(existsSync(env1));
    const att1Bytes = readFileSync(env1);
    const att1Hash = keccak256(toHex(att1Bytes));
    const att1 = JSON.parse(att1Bytes.toString("utf8"));
    assert.equal(att1.seq, 1);
    assert.equal(att1.reserve, "0");

    // Verify succeeds using ONLY public key dir
    r = await runScript(CLI, ["verify", env1, "--pub", s.pubDir, "--asset", ASSET]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /VALID:/);
    assert.match(r.stdout.toLowerCase(), /simulated custodian/);

    // Verify rejects tampered file
    const tamperedPath = resolve(s.root, "tampered.att.json");
    writeFileSync(tamperedPath, JSON.stringify({ ...att1, reserve: "999" }));
    r = await runScript(CLI, ["verify", tamperedPath, "--pub", s.pubDir, "--asset", ASSET]);
    assert.equal(r.code, EXIT.ATTESTATION);
    assert.match(r.stderr, /BadAttestationSig/);

    // BOOK_BEHIND_CHAIN stops and signs nothing
    const env2 = resolve(s.custDir, "envelopes", `${ASSET}.seq2.att.json`);
    resetChain({
      state: 2,
      registrySeq: 5,
      sourceLatest: { assetId: ASSET_ID, reserve: 100n, seq: 5n, valuationTs: BigInt(NOW) },
      sourceEnvelopeHash: "0x" + "77".repeat(32),
    });
    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "500000000000000000000",
      "--fineness",
      "9999",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stderr, /BOOK_BEHIND_CHAIN/);
    assert.ok(!existsSync(env2));

    // KEY_INCIDENT (same seq, different hash) stops and signs nothing
    resetChain({
      state: 2,
      registrySeq: 1,
      sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 1n, valuationTs: BigInt(NOW) },
      sourceEnvelopeHash: "0x" + "88".repeat(32),
    });
    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "500000000000000000000",
      "--fineness",
      "9999",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stderr, /KEY_INCIDENT/);
    assert.ok(!existsSync(env2));

    // In step -> book command passes
    resetChain({
      state: 2,
      registrySeq: 1,
      sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 1n, valuationTs: BigInt(NOW) },
      sourceEnvelopeHash: att1Hash,
    });
    r = await runScript(CLI, ["book", ASSET, "--dir", s.custDir, "--deployments", s.depPath]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /status: IN_STEP/);

    // Edit line 1 once a second line exists (its prevHash chains to line 1) -> book & sign both fail
    const bp = bookPath(s.custDir, ASSET);
    appendBookEntry(
      bp,
      {
        seq: 1,
        reserve: "0",
        valuationTs: att1.valuationTs,
        envelopeHash: att1Hash,
        status: "submitted",
      },
      ASSET,
    );
    writeFileSync(bp, readFileSync(bp, "utf8").replace('"0"', '"1"'));
    r = await runScript(CLI, ["book", ASSET, "--dir", s.custDir, "--deployments", s.depPath]);
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stderr, /BookIntegrityError/);
    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "1000",
      "--fineness",
      "9999",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stderr, /BookIntegrityError/);
  } finally {
    rmSync(s.root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- m3:attest tests

test("AC-T8-6, AC-T8-7, AC-T8-8: attest admit refuses non-LIVE, works without private key, enforces rotation & mismatch check", async () => {
  const s = makeTempSetup();
  try {
    // Keypair 1
    let r = await runScript(CLI, ["keygen", "--dir", s.custDir]);
    assert.equal(r.code, 0, r.stderr);
    cpSync(resolve(s.custDir, "custodian.mldsa65.pub"), resolve(s.pubDir, "custodian.mldsa65.pub"));
    cpSync(resolve(s.custDir, "custodian.json"), resolve(s.pubDir, "custodian.json"));

    const priv1 = readFileSync(resolve(s.custDir, "custodian.mldsa65.key"));
    const att2 = await signFixtureAttestation({
      addon,
      privateKey: priv1,
      chainId: 31337,
      assetRef: ASSET,
      reserve: "999900000000000000000",
      seq: 2,
      valuationTs: NOW - 30,
    });
    const att2Path = resolve(s.root, "seq2.att.json");
    const att2Bytes = Buffer.from(JSON.stringify(att2, null, 2) + "\n", "utf8");
    const att2Hash = keccak256(toHex(att2Bytes));
    writeFileSync(att2Path, att2Bytes);

    // AC-T8-7: delete custodian private key directory completely before submit/admit!
    rmSync(s.custDir, { recursive: true, force: true });
    assert.ok(!existsSync(s.custDir));

    // AC-T8-6: refuse admit on UNREGISTERED (0), PENDING (1), and FROZEN (3)
    for (const st of [0, 1, 3]) {
      resetChain({
        state: st,
        registrySeq: 1,
        sourceLatest: {
          assetId: ASSET_ID,
          reserve: 999900000000000000000n,
          seq: 2n,
          valuationTs: BigInt(NOW - 30),
        },
        sourceEnvelopeHash: att2Hash,
      });
      r = await runScript(
        ATTEST,
        ["admit", att2Path, "--pub", s.pubDir, "--deployments", s.depPath, "--dry-run"],
        { M3_AGENT_PK: AGENT_PK },
      );
      assert.equal(r.code, EXIT.CHAIN, `expected refusal for state ${st}: ${r.stderr}`);
      assert.match(r.stderr, /AssetNotLiveForReattestation/);
    }

    // Hostile submitter field mismatch caught on admit
    resetChain({
      state: 2,
      registrySeq: 1,
      sourceLatest: {
        assetId: ASSET_ID,
        reserve: 9999000000000000000000n, // tampered reserve!
        seq: 2n,
        valuationTs: BigInt(NOW - 30),
      },
      sourceEnvelopeHash: att2Hash,
    });
    r = await runScript(
      ATTEST,
      ["admit", att2Path, "--pub", s.pubDir, "--deployments", s.depPath, "--dry-run"],
      { M3_AGENT_PK: AGENT_PK },
    );
    assert.equal(r.code, EXIT.ATTESTATION);
    assert.match(r.stderr, /AttestationMismatch\(reserve\)/);

    // Dry-run submit works without custodian private key (AC-T8-7)
    resetChain({
      state: 2,
      registrySeq: 1,
      sourceLatest: {
        assetId: ASSET_ID,
        reserve: 999900000000000000000n,
        seq: 1n,
        valuationTs: BigInt(NOW - 3600),
      },
      sourceEnvelopeHash: "0x" + "11".repeat(32),
    });
    r = await runScript(
      ATTEST,
      ["submit", att2Path, "--pub", s.pubDir, "--deployments", s.depPath, "--dry-run"],
      { M3_SUBMITTER_PK: SUBMITTER_PK },
    );
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout.toLowerCase(), /simulated custodian/);

    // Dry-run admit works on LIVE asset when source matches verified envelope
    resetChain({
      state: 2,
      registrySeq: 1,
      sourceLatest: {
        assetId: ASSET_ID,
        reserve: 999900000000000000000n,
        seq: 2n,
        valuationTs: BigInt(NOW - 30),
      },
      sourceEnvelopeHash: att2Hash,
    });
    r = await runScript(
      ATTEST,
      ["admit", att2Path, "--pub", s.pubDir, "--deployments", s.depPath, "--dry-run"],
      { M3_AGENT_PK: AGENT_PK },
    );
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /DRY RUN: checks passed/);

    // AC-T8-8: rotate custodian key -> old envelope fails, new envelope with next seq passes
    const custDir2 = resolve(s.root, "custodian-v2");
    r = await runScript(CLI, ["keygen", "--dir", custDir2]);
    assert.equal(r.code, 0, r.stderr);
    cpSync(resolve(custDir2, "custodian.mldsa65.pub"), resolve(s.pubDir, "custodian.mldsa65.pub"));
    cpSync(resolve(custDir2, "custodian.json"), resolve(s.pubDir, "custodian.json"));

    r = await runScript(
      ATTEST,
      ["submit", att2Path, "--pub", s.pubDir, "--deployments", s.depPath, "--dry-run"],
      { M3_SUBMITTER_PK: SUBMITTER_PK },
    );
    assert.equal(r.code, EXIT.ATTESTATION);
    assert.match(r.stderr, /BadAttestationSig/);

    const priv2 = readFileSync(resolve(custDir2, "custodian.mldsa65.key"));
    const att3 = await signFixtureAttestation({
      addon,
      privateKey: priv2,
      chainId: 31337,
      assetRef: ASSET,
      reserve: "999900000000000000000",
      seq: 3,
      valuationTs: NOW - 10,
    });
    const att3Path = resolve(s.root, "seq3.att.json");
    writeFileSync(att3Path, JSON.stringify(att3, null, 2) + "\n");
    r = await runScript(
      ATTEST,
      ["submit", att3Path, "--pub", s.pubDir, "--deployments", s.depPath, "--dry-run"],
      { M3_SUBMITTER_PK: SUBMITTER_PK },
    );
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /seq 3/);
  } finally {
    rmSync(s.root, { recursive: true, force: true });
  }
});

test("AC-T8-10: isMain guard matches pathToFileURL on Windows for cli.mjs and attest.mjs", () => {
  assert.ok(isMain(pathToFileURL(CLI).href, CLI));
  assert.ok(isMain(pathToFileURL(ATTEST).href, ATTEST));
  assert.ok(!isMain(pathToFileURL(CLI).href, ATTEST));
});

test("DBG-01: book is written before envelope, existing envelope refused, unwritable book leaves no envelope", async () => {
  const s = makeTempSetup();
  const bp = bookPath(s.custDir, ASSET);
  try {
    resetChain({
      state: 2,
      registrySeq: 0,
      sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 0n, valuationTs: 0n },
      sourceEnvelopeHash: ZERO_HASH,
    });
    let r = await runScript(CLI, ["keygen", "--dir", s.custDir]);
    assert.equal(r.code, 0, r.stderr);

    // Sign seq 1 normally
    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "1000",
      "--fineness",
      "9999",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, 0, r.stderr);
    const env1 = resolve(s.custDir, "envelopes", `${ASSET}.seq1.att.json`);
    const env1Bytes = readFileSync(env1);
    const env1Hash = keccak256(toHex(env1Bytes));

    // Advance chain to seq 1 so seq 2 can be attempted
    resetChain({
      state: 2,
      registrySeq: 1,
      sourceLatest: { assetId: ASSET_ID, reserve: 999n, seq: 1n, valuationTs: BigInt(NOW) },
      sourceEnvelopeHash: env1Hash,
    });

    // 1. Read-only book -> BookWriteFailed and no seq 2 envelope written
    const env2 = resolve(s.custDir, "envelopes", `${ASSET}.seq2.att.json`);
    chmodSync(bp, 0o444);
    try {
      r = await runScript(CLI, [
        "sign",
        "--dir",
        s.custDir,
        "--asset",
        ASSET,
        "--gross",
        "2000",
        "--fineness",
        "9999",
        "--deployments",
        s.depPath,
        "--yes",
      ]);
      assert.equal(r.code, EXIT.BOOK);
      assert.match(r.stderr, /BookWriteFailed/);
      assert.ok(!existsSync(env2), "envelope must not be written when book write fails");
    } finally {
      chmodSync(bp, 0o666);
    }

    // 2. Existing envelope file -> EnvelopeAlreadyExists and book unchanged
    writeFileSync(env2, "pre-existing\n");
    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "2000",
      "--fineness",
      "9999",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, EXIT.INPUT);
    assert.match(r.stderr, /EnvelopeAlreadyExists/);
    assert.equal(readAndVerifyBook(bp, ASSET).highestSeq, 1);
    rmSync(env2);

    // 3. Unwritable envelope path -> EnvelopeWriteFailed, book consumes seq 2, next sign refuses reuse
    const blocker = resolve(s.root, "blocker");
    writeFileSync(blocker, "not a directory\n");
    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "2000",
      "--fineness",
      "9999",
      "--out",
      resolve(blocker, "seq2.att.json"),
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, EXIT.INPUT);
    assert.match(r.stderr, /EnvelopeWriteFailed/);
    assert.equal(readAndVerifyBook(bp, ASSET).highestSeq, 2);

    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "9000",
      "--fineness",
      "9999",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stderr, /UNPOSTED_SLIP/);

    // Void seq 2 -> next sign uses seq 3 (never reuses seq 2)
    r = await runScript(CLI, [
      "void",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--seq",
      "2",
      "--reason",
      "envelope write failed",
      "--deployments",
      s.depPath,
    ]);
    assert.equal(r.code, 0, r.stderr);

    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "9000",
      "--fineness",
      "9999",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, 0, r.stderr);
    const env3 = resolve(s.custDir, "envelopes", `${ASSET}.seq3.att.json`);
    assert.ok(existsSync(env3));
    assert.equal(JSON.parse(readFileSync(env3, "utf8")).seq, 3);
  } finally {
    if (existsSync(bp)) chmodSync(bp, 0o666);
    rmSync(s.root, { recursive: true, force: true });
  }
});

test("DBG-02: void refuses a slip already on chain and allows an unposted slip", async () => {
  const s = makeTempSetup();
  try {
    resetChain({
      state: 2,
      registrySeq: 0,
      sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 0n, valuationTs: 0n },
      sourceEnvelopeHash: ZERO_HASH,
    });
    let r = await runScript(CLI, ["keygen", "--dir", s.custDir]);
    assert.equal(r.code, 0, r.stderr);

    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "1000",
      "--fineness",
      "9999",
      "--deployments",
      s.depPath,
      "--yes",
    ]);
    assert.equal(r.code, 0, r.stderr);
    const bp = bookPath(s.custDir, ASSET);
    const beforeBook = readFileSync(bp, "utf8");

    // Chain now holds seq 1 (on source only) -> void must fail
    resetChain({
      state: 2,
      registrySeq: 0,
      sourceLatest: { assetId: ASSET_ID, reserve: 999n, seq: 1n, valuationTs: BigInt(NOW) },
      sourceEnvelopeHash: "0x" + "11".repeat(32),
    });
    r = await runScript(CLI, [
      "void",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--seq",
      "1",
      "--deployments",
      s.depPath,
    ]);
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stderr, /CannotVoidSlip/);
    assert.equal(readFileSync(bp, "utf8"), beforeBook);

    // Chain behind seq 1 -> void succeeds
    resetChain({
      state: 2,
      registrySeq: 0,
      sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 0n, valuationTs: 0n },
      sourceEnvelopeHash: ZERO_HASH,
    });
    r = await runScript(CLI, [
      "void",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--seq",
      "1",
      "--deployments",
      s.depPath,
    ]);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(readAndVerifyBook(bp, ASSET).bySeq.get(1).latestStatus, "void");
  } finally {
    rmSync(s.root, { recursive: true, force: true });
  }
});

test("DBG-03 & DBG-13: unknown flags, missing flag values, and undeployed contracts return named errors", async () => {
  const s = makeTempSetup();
  try {
    let r = await runScript(CLI, ["keygen", "--dir", s.custDir]);
    assert.equal(r.code, 0, r.stderr);
    cpSync(resolve(s.custDir, "custodian.mldsa65.pub"), resolve(s.pubDir, "custodian.mldsa65.pub"));
    cpSync(resolve(s.custDir, "custodian.json"), resolve(s.pubDir, "custodian.json"));
    const priv = readFileSync(resolve(s.custDir, "custodian.mldsa65.key"));
    const att = await signFixtureAttestation({
      addon,
      privateKey: priv,
      chainId: 31337,
      assetRef: ASSET,
      reserve: "999900000000000000000",
      seq: 2,
      valuationTs: NOW - 30,
    });
    const attPath = resolve(s.root, "seq2.att.json");
    writeFileSync(attPath, JSON.stringify(att, null, 2) + "\n");

    // DBG-03: mistyped --dryrun on attest submit must fail with UnknownFlag and send 0 txs
    resetChain({
      state: 2,
      registrySeq: 1,
      sourceLatest: { assetId: ASSET_ID, reserve: 999n, seq: 1n, valuationTs: BigInt(NOW - 60) },
      sourceEnvelopeHash: "0x" + "11".repeat(32),
    });
    r = await runScript(
      ATTEST,
      ["submit", attPath, "--pub", s.pubDir, "--deployments", s.depPath, "--dryrun"],
      { M3_SUBMITTER_PK: SUBMITTER_PK },
    );
    assert.equal(r.code, EXIT.INPUT);
    assert.match(r.stderr, /UnknownFlag/);
    assert.equal(chainState.txCount, 0);

    // DBG-03: unknown flags on cli.mjs
    r = await runScript(CLI, ["keygen", "--bogus"]);
    assert.equal(r.code, EXIT.INPUT);
    assert.match(r.stderr, /UnknownFlag/);
    r = await runScript(CLI, [
      "sign",
      "--dir",
      s.custDir,
      "--asset",
      ASSET,
      "--gross",
      "1000",
      "--fineness",
      "9999",
      "--bogus",
      "--yes",
    ]);
    assert.equal(r.code, EXIT.INPUT);
    assert.match(r.stderr, /UnknownFlag/);

    // DBG-13: missing flag values produce named error, no stack trace
    for (const [script, args] of [
      [CLI, ["keygen", "--dir"]],
      [CLI, ["keygen", "--dir="]],
      [ATTEST, ["submit", attPath, "--pub"]],
    ]) {
      r = await runScript(script, args, { M3_SUBMITTER_PK: SUBMITTER_PK });
      assert.equal(r.code, EXIT.INPUT);
      assert.match(r.stderr, /MissingFlagValue/);
      assert.doesNotMatch(r.stderr, /\n\s+at /);
    }

    // DBG-13: missing contract code produces DeploymentNotOnChain, no stack trace
    resetChain({ noCode: true });
    r = await runScript(
      ATTEST,
      ["submit", attPath, "--pub", s.pubDir, "--deployments", s.depPath, "--dry-run"],
      { M3_SUBMITTER_PK: SUBMITTER_PK },
    );
    assert.equal(r.code, EXIT.CHAIN);
    assert.match(r.stderr, /DeploymentNotOnChain/);
    assert.doesNotMatch(r.stderr, /\n\s+at /);

    r = await runScript(CLI, ["book", ASSET, "--dir", s.custDir, "--deployments", s.depPath]);
    assert.equal(r.code, EXIT.CHAIN);
    assert.match(r.stderr, /DeploymentNotOnChain/);
    assert.doesNotMatch(r.stderr, /\n\s+at /);
  } finally {
    rmSync(s.root, { recursive: true, force: true });
  }
});

test("DBG-09: book --rebuild starts at deployBlock and chunks eth_getLogs to <= 10M blocks", async () => {
  const s = makeTempSetup();
  try {
    writeFileSync(
      s.depPath,
      JSON.stringify({
        deployBlock: 5_000_000,
        assetRegistry: FAKE_REGISTRY,
        attestationSource: FAKE_SOURCE,
      }),
    );
    resetChain({
      state: 2,
      blockNumber: 26_000_000n,
      registrySeq: 0,
      sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 0n, valuationTs: 0n },
      sourceEnvelopeHash: ZERO_HASH,
    });
    const r = await runScript(CLI, [
      "book",
      ASSET,
      "--dir",
      s.custDir,
      "--deployments",
      s.depPath,
      "--rebuild",
    ]);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(logRequests.length, 3);
    assert.deepEqual(
      logRequests.map((q) => [BigInt(q.fromBlock), BigInt(q.toBlock)]),
      [
        [5_000_000n, 14_999_999n],
        [15_000_000n, 24_999_999n],
        [25_000_000n, 26_000_000n],
      ],
    );
  } finally {
    rmSync(s.root, { recursive: true, force: true });
  }
});

test("DBG-15: every command that uses the chain names an unreachable RPC, without its key", async () => {
  const s = makeTempSetup();
  try {
    let r = await runScript(CLI, ["keygen", "--dir", s.custDir]);
    assert.equal(r.code, 0, r.stderr);
    cpSync(resolve(s.custDir, "custodian.mldsa65.pub"), resolve(s.pubDir, "custodian.mldsa65.pub"));
    cpSync(resolve(s.custDir, "custodian.json"), resolve(s.pubDir, "custodian.json"));
    const att = await signFixtureAttestation({
      addon,
      privateKey: readFileSync(resolve(s.custDir, "custodian.mldsa65.key")),
      chainId: 31337,
      assetRef: ASSET,
      reserve: "1",
      seq: 1,
      valuationTs: NOW,
    });
    const attPath = resolve(s.root, "a.att.json");
    writeFileSync(attPath, JSON.stringify(att));
    const bp = bookPath(s.custDir, ASSET);
    appendBookEntry(
      bp,
      {
        seq: 1,
        reserve: "1",
        valuationTs: NOW,
        envelopeHash: "0x" + "aa".repeat(32),
        status: "signed",
      },
      ASSET,
    );

    // A port that was open a moment ago and is closed now.
    const closed = createServer();
    await new Promise((ok) => closed.listen(0, "127.0.0.1", ok));
    const { port } = closed.address();
    await new Promise((ok) => closed.close(ok));
    const url = `http://user:pw-secret@127.0.0.1:${port}/v2/path-secret?k=query-secret`;

    const dirArgs = ["--dir", s.custDir, "--deployments", s.depPath];
    const pubArgs = ["--pub", s.pubDir, "--deployments", s.depPath];
    const signArgs = ["--asset", ASSET, "--gross", "1", "--fineness", "9999", "--yes"];
    const keys = { M3_SUBMITTER_PK: SUBMITTER_PK, M3_AGENT_PK: AGENT_PK, M3_RPC_URL: url };
    for (const [script, args] of [
      [CLI, ["sign", ...signArgs, ...dirArgs]],
      [CLI, ["void", "--asset", ASSET, "--seq", "1", ...dirArgs]],
      [CLI, ["ack", "--asset", ASSET, "--seq", "1", "--reason", "x", ...dirArgs]],
      [CLI, ["book", ASSET, ...dirArgs]],
      [CLI, ["book", ASSET, "--rebuild", ...dirArgs]],
      [CLI, ["verify", attPath, "--pub", s.pubDir]],
      [ATTEST, ["submit", attPath, ...pubArgs]],
      [ATTEST, ["admit", attPath, ...pubArgs]],
    ]) {
      const label = args.slice(0, 2).join(" ");
      r = await runScript(script, args, keys);
      assert.equal(r.code, EXIT.CHAIN, `${label}: ${r.stderr}`);
      assert.match(r.stderr, new RegExp(`RpcUnreachable: .*127\\.0\\.0\\.1:${port}`), label);
      assert.doesNotMatch(r.stdout + r.stderr, /secret|\n\s+at /, label);
    }
    // The connection can also drop later, inside a viem call.
    for (const mode of ["drop", "http-500"]) {
      resetChain({ failAfterChainId: mode });
      r = await runScript(ATTEST, ["submit", attPath, ...pubArgs], {
        ...keys,
        M3_RPC_URL: `${rpcUrl}/v2/path-secret`,
      });
      assert.equal(r.code, EXIT.CHAIN, r.stderr);
      assert.match(r.stderr, /RpcUnreachable/);
      assert.doesNotMatch(r.stdout + r.stderr, /secret|\n\s+at /);
    }
  } finally {
    resetChain();
    rmSync(s.root, { recursive: true, force: true });
  }
});
