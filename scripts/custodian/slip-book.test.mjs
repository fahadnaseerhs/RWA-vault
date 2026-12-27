/**
 * Slip book, stage 1 (T8.5 spec §9: AC-SB-1, AC-SB-2) and Fahad's rulings of 2026-12-25:
 * preview by default (Q33, AC-T8-11) and a cancelled slip found on chain (Q35, AC-T8-12).
 */
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { TransactionReceiptNotFoundError, keccak256, toHex } from "viem";
import { acquireBookLock } from "./book-lock.mjs";
import {
  EXIT,
  ZERO_HASH,
  appendBookEntry,
  bookPath,
  readAndVerifyBook,
  reconcileBookWithChain,
} from "./book.mjs";
import { waitForReceipt, withRpc } from "./rpc-errors.mjs";
import {
  AGENT_PK,
  ASSET,
  ASSET_ID,
  ATTEST,
  CLI,
  NOW,
  SUBMITTER_PK,
  chainState,
  makeTempSetup,
  resetChain,
  rpcUrl,
  runScript,
  server,
} from "./test-chain.mjs";

const H1 = "0x" + "11".repeat(32);
const H2 = "0x" + "22".repeat(32);

/** One custodian key for the whole file: making one takes seconds. */
let keys;
before(async () => {
  keys = makeTempSetup();
  const r = await runScript(CLI, ["keygen", "--dir", keys.custDir]);
  assert.equal(r.code, 0, r.stderr);
});
after(() => rmSync(keys.root, { recursive: true, force: true }));

function setup() {
  const s = makeTempSetup();
  cpSync(keys.custDir, s.custDir, { recursive: true });
  for (const f of ["custodian.mldsa65.pub", "custodian.json"]) {
    cpSync(resolve(s.custDir, f), resolve(s.pubDir, f));
  }
  s.book = bookPath(s.custDir, ASSET);
  s.common = ["--dir", s.custDir, "--deployments", s.depPath];
  s.signArgs = ["sign", "--asset", ASSET, "--gross", "1000", "--fineness", "9999", ...s.common];
  s.sign = (...extra) => runScript(CLI, [...s.signArgs, "--yes", ...extra]);
  s.cli = (cmd, ...args) => runScript(CLI, [cmd, ...args, ...s.common]);
  s.attest = (cmd, seq, ...extra) =>
    runScript(
      ATTEST,
      [cmd, s.envelope(seq), "--pub", s.pubDir, "--deployments", s.depPath, ...extra],
      cmd === "submit" ? { M3_SUBMITTER_PK: SUBMITTER_PK } : { M3_AGENT_PK: AGENT_PK },
    );
  s.envelope = (seq) => resolve(s.custDir, "envelopes", `${ASSET}.seq${seq}.att.json`);
  s.read = () => readAndVerifyBook(s.book, ASSET);
  s.cleanup = () => rmSync(s.root, { recursive: true, force: true });
  return s;
}

/** Nothing attested yet; the lot is LIVE so that `admit` can be tried too. */
function emptyChain(over = {}) {
  resetChain({
    registrySeq: 0,
    registryReserve: 0n,
    sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 0n, valuationTs: 0n },
    sourceEnvelopeHash: ZERO_HASH,
    ...over,
  });
}

/** Starts a command that asks questions. `onQuestion(n, child)` runs at the n-th question. */
function interactive(args, onQuestion, nodeArgs = [], env = {}) {
  const child = spawn(process.execPath, [...nodeArgs, CLI, ...args], {
    env: { ...process.env, M3_RPC_URL: rpcUrl, ...env },
  });
  let stdout = "";
  let stderr = "";
  let asked = 0;
  child.stderr.on("data", (d) => (stderr += d));
  child.stdout.on("data", (d) => {
    stdout += d;
    const questions = stdout.split('Type "yes"').length - 1;
    while (asked < questions) onQuestion(++asked, child);
  });
  return new Promise((ok) => child.on("close", (code) => ok({ code, stdout, stderr })));
}

/** The pid of a process that ran on this computer and has ended. */
async function deadPid() {
  const child = spawn(process.execPath, ["-e", ""]);
  await new Promise((ok) => child.on("close", ok));
  return child.pid;
}

function plantLock(book, holder) {
  mkdirSync(dirname(book), { recursive: true });
  writeFileSync(
    `${book}.lock`,
    JSON.stringify({
      token: "t",
      host: hostname(),
      command: "cli.mjs sign",
      since: "x",
      ...holder,
    }),
  );
}

const entry = (seq, status, envelopeHash, over = {}) => ({
  seq,
  reserve: "100",
  valuationTs: NOW,
  envelopeHash,
  status,
  ...over,
});

// ---------------------------------------------------------------- Q33: preview by default

test("AC-T8-11: submit and admit send only with --broadcast", async () => {
  const s = setup();
  try {
    emptyChain();
    let r = await s.sign();
    assert.equal(r.code, 0, r.stderr);

    for (const [cmd, call] of [
      ["submit", "submitAttestation"],
      ["admit", "admit"],
    ]) {
      const before = JSON.stringify(chainState, (_, v) => (typeof v === "bigint" ? `${v}` : v));
      const unchanged = () =>
        assert.equal(
          JSON.stringify(chainState, (_, v) => (typeof v === "bigint" ? `${v}` : v)),
          before,
          `${cmd} changed the chain`,
        );
      for (const extra of [[], ["--dry-run"]]) {
        r = await s.attest(cmd, 1, ...extra);
        assert.equal(r.code, 0, r.stderr);
        assert.match(r.stdout, /WOULD SEND/);
        assert.match(r.stdout, new RegExp(`call: +${call}\n`));
        assert.match(r.stdout, /nothing was sent.*--broadcast/);
        unchanged();
      }
      r = await s.attest(cmd, 1, "--dry-run", "--broadcast");
      assert.equal(r.code, EXIT.INPUT);
      assert.match(r.stderr, /ConflictingFlags/);
      unchanged();

      const started = Date.now();
      r = await s.attest(cmd, 1, "--broadcast");
      assert.equal(r.code, 0, r.stderr);
      assert.ok(Date.now() - started < 60_000, `${cmd} must end once its receipt is in`);
      assert.match(r.stdout, /RECEIPT/);
      assert.doesNotMatch(r.stdout, /nothing was sent/);
    }
    assert.equal(chainState.txCount, 2);
    assert.equal(chainState.registrySeq, 1);
  } finally {
    s.cleanup();
  }
});

test("waiting for a receipt polls until it is there, and names a transaction that is not mined", async () => {
  let asked = 0;
  const client = {
    async getTransactionReceipt({ hash }) {
      if (++asked < 3) throw new TransactionReceiptNotFoundError({ hash });
      return { status: "success" };
    },
  };
  const quick = { timeoutMs: 1_000, pollMs: 1 };
  assert.deepEqual(await waitForReceipt(client, H1, quick), { status: "success" });
  assert.equal(asked, 3);

  asked = -Infinity; // never mined
  const waiting = withRpc("http://x", () =>
    waitForReceipt(client, H1, { timeoutMs: 20, pollMs: 1 }),
  );
  await assert.rejects(waiting, /TransactionNotConfirmed: /);
});

// ---------------------------------------------------------------- Q35: a cancelled slip on chain

test("AC-T8-12: a void slip on chain stops book and sign until it is acknowledged", async () => {
  const s = setup();
  try {
    emptyChain();
    let r = await s.sign();
    assert.equal(r.code, 0, r.stderr);

    // Too early: nothing is void, then nothing is on chain.
    r = await s.cli("ack", "--asset", ASSET, "--seq", "1", "--reason", "x");
    assert.match(r.stderr, /NothingToAcknowledge/);
    r = await s.cli("void", "--asset", ASSET, "--seq", "1", "--reason", "bar reweighed");
    assert.equal(r.code, 0, r.stderr);
    r = await s.cli("ack", "--asset", ASSET, "--seq", "1", "--reason", "x");
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stderr, /NothingToAcknowledge/);

    // The submitter still has the file and posts it.
    r = await s.attest("submit", 1, "--broadcast");
    assert.equal(r.code, 0, r.stderr);

    const bookBefore = readFileSync(s.book, "utf8");
    const nothingWritten = () => {
      assert.equal(readFileSync(s.book, "utf8"), bookBefore);
      assert.ok(!existsSync(s.envelope(2)));
    };
    r = await s.cli("book", ASSET);
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stdout, /status: VOID_SLIP_ON_CHAIN/);
    assert.match(r.stdout, /Slip 1 .*cancelled slip: 999\. Reserve on chain now: 999\./);
    r = await s.sign();
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stderr, /VOID_SLIP_ON_CHAIN/);
    for (const bad of [
      ["--seq", "1"],
      ["--seq", "1", "--reason", "  "],
    ]) {
      r = await s.cli("ack", "--asset", ASSET, ...bad);
      assert.equal(r.code, EXIT.INPUT, "a reason is required");
    }
    nothingWritten();

    r = await s.cli("ack", "--asset", ASSET, "--seq", "1", "--reason", "submitter posted late");
    assert.equal(r.code, 0, r.stderr);
    const after = readFileSync(s.book, "utf8");
    assert.ok(after.startsWith(bookBefore), "a new line, never an edit");
    assert.equal(s.read().entries.at(-1).reason, "submitter posted late");

    r = await s.cli("ack", "--asset", ASSET, "--seq", "1", "--reason", "again");
    assert.match(r.stderr, /NothingToAcknowledge/);
    r = await s.sign();
    assert.equal(r.code, 0, r.stderr);
    assert.equal(JSON.parse(readFileSync(s.envelope(2), "utf8")).seq, 2);
  } finally {
    s.cleanup();
  }
});

test("Q35: the source and the registry are both checked, before the B/C rows", () => {
  const dir = mkdtempSync(resolve(tmpdir(), "qora-void-"));
  try {
    const p = bookPath(dir, ASSET);
    appendBookEntry(p, entry(1, "signed", H1), ASSET);
    appendBookEntry(p, entry(1, "void", H1), ASSET);
    appendBookEntry(p, entry(2, "signed", H2), ASSET);
    const status = (chain) => reconcileBookWithChain(readAndVerifyBook(p, ASSET), chain).status;
    const atSource = { sourceSeq: 1, sourceEnvelopeHash: H1, registrySeq: 0 };
    const atRegistry = { sourceSeq: 2, sourceEnvelopeHash: H2, registrySeq: 1 };
    assert.equal(status(atSource), "VOID_SLIP_ON_CHAIN"); // B > C would say UNPOSTED_SLIP
    assert.equal(status(atRegistry), "VOID_SLIP_ON_CHAIN"); // B == C would say IN_STEP
    assert.equal(status({ ...atSource, sourceEnvelopeHash: H2 }), "KEY_INCIDENT");
    appendBookEntry(p, entry(1, "acknowledged", H1, { reason: "seen" }), ASSET);
    assert.equal(status(atRegistry), "IN_STEP");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- stage 1: one number, one slip

test("a used seq is refused, and only a reserved number may be filled in", () => {
  const dir = mkdtempSync(resolve(tmpdir(), "qora-used-"));
  try {
    const p = bookPath(dir, ASSET);
    const refuse = (e, code) => {
      const text = readFileSync(p, "utf8");
      assert.throws(() => appendBookEntry(p, e, ASSET), code);
      assert.equal(readFileSync(p, "utf8"), text);
    };
    appendBookEntry(p, entry(1, "signed", H1), ASSET); // a book from before stage 1
    refuse(entry(1, "signed", H2), /SequenceAlreadyUsed/); // finding F1
    refuse(entry(1, "reserved", ZERO_HASH), /SequenceAlreadyUsed/);
    refuse(entry(2, "reserved", H2), /zero envelopeHash/);

    appendBookEntry(p, entry(2, "reserved", ZERO_HASH), ASSET);
    refuse(entry(2, "reserved", ZERO_HASH), /SequenceAlreadyUsed/);
    refuse(entry(2, "submitted", ZERO_HASH), /only be signed or voided/);
    refuse(entry(2, "signed", ZERO_HASH), /must have an envelopeHash/);
    refuse(entry(2, "signed", H2, { reserve: "101" }), /differs from what was reserved/);
    appendBookEntry(p, entry(2, "signed", H2), ASSET);
    refuse(entry(2, "signed", H1), /SequenceAlreadyUsed/);

    appendBookEntry(p, entry(3, "reserved", ZERO_HASH), ASSET);
    appendBookEntry(p, entry(3, "void", ZERO_HASH), ASSET);
    refuse(entry(3, "signed", H1), /SequenceAlreadyUsed/); // voided while it was being signed
    refuse(entry(3, "acknowledged", ZERO_HASH), /requires a reason/);
    assert.equal(readAndVerifyBook(p, ASSET).highestSeq, 3);

    // A last line without its newline is legal; the next line must not be glued to it.
    writeFileSync(p, readFileSync(p, "utf8").trimEnd());
    appendBookEntry(p, entry(4, "signed", "0x" + "44".repeat(32)), ASSET);
    assert.equal(readAndVerifyBook(p, ASSET).highestSeq, 4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a lock is taken over only from a process that is gone, and is named", async () => {
  const dir = mkdtempSync(resolve(tmpdir(), "qora-lock-"));
  try {
    const p = bookPath(dir, ASSET);
    const reports = [];
    const quick = { timeoutMs: 100, report: (m) => reports.push(m) };

    const held = acquireBookLock(p);
    assert.throws(
      () => acquireBookLock(p, quick),
      new RegExp(`BookLocked: .*process ${process.pid} on`),
    );
    held.release();

    const pid = await deadPid();
    plantLock(p, { pid, host: "another-computer" }); // cannot be checked from here
    assert.throws(() => acquireBookLock(p, quick), /BookLocked: .*another-computer/);
    writeFileSync(`${p}.lock`, "");
    assert.throws(() => acquireBookLock(p, quick), /BookLocked: .*delete .*\.lock/);
    assert.deepEqual(reports, []);

    plantLock(p, { pid });
    const lock = acquireBookLock(p, quick);
    assert.match(reports.join(), new RegExp(`StaleLockTakenOver: .*process ${pid} on`));
    lock.release();
    assert.deepEqual(readdirSync(dirname(p)), [], "no lock files are left behind");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("if the number changes while the person reads, the new summary is shown and asked again", async () => {
  const s = setup();
  // The envelopes go too: `sign` rightly refuses a number whose envelope file already exists.
  const startOver = () => {
    rmSync(s.book, { force: true });
    rmSync(resolve(s.custDir, "envelopes"), { recursive: true, force: true });
    emptyChain();
  };
  try {
    for (const second of ["no", "yes"]) {
      startOver();
      let other;
      const r = await interactive(s.signArgs, async (n, child) => {
        if (n === 2) return child.stdin.end(`${second}\n`);
        // Before the first "yes", a second person signs number 1. The open question holds no lock.
        other = await s.sign();
        child.stdin.write("yes\n");
      });
      assert.equal(other.code, 0, other.stderr);
      assert.match(r.stdout, /next seq: +1 [^]*no longer the next one[^]*next seq: +2 /);
      assert.equal(r.code, second === "yes" ? 0 : EXIT.ABORTED, r.stderr);
      assert.equal(s.read().highestSeq, second === "yes" ? 2 : 1);
      assert.equal(existsSync(s.envelope(2)), second === "yes");
    }

    // End of input at the question is a "no", not a hang.
    startOver();
    const r = await interactive(s.signArgs, (_, child) => child.stdin.end());
    assert.equal(r.code, EXIT.ABORTED, r.stderr);
    assert.ok(!existsSync(s.book));
  } finally {
    s.cleanup();
  }
});

test("a long wait for the lock is not mistaken for an unreachable RPC", async () => {
  const s = setup();
  const usual = server.keepAliveTimeout;
  try {
    emptyChain();
    server.keepAliveTimeout = 3_000; // the server drops idle connections while the command waits
    const lock = acquireBookLock(s.book);
    const run = s.sign();
    while (!readdirSync(dirname(s.book)).some((f) => f.endsWith(".new"))) await sleep(20);
    await sleep(5_500);
    lock.release();
    const r = await run;
    assert.equal(r.code, 0, r.stderr);
  } finally {
    server.keepAliveTimeout = usual;
    s.cleanup();
  }
});

test("AC-SB-1: 20 overlapping signs give 20 different numbers and a readable book", async () => {
  const s = setup();
  try {
    emptyChain();
    const N = 20;
    const waiting = [];
    const pid = await deadPid();
    // Everyone has read "next seq: 1" before anyone answers. A dead lock lies in the way as well.
    const answer = (n, child) => {
      if (n > 1) return child.stdin.write("yes\n");
      waiting.push(child);
      if (waiting.length < N) return;
      plantLock(s.book, { pid });
      for (const c of waiting) c.stdin.write("yes\n");
    };
    const runs = await Promise.all(
      Array.from({ length: N }, () => interactive(s.signArgs, answer)),
    );
    for (const r of runs) assert.equal(r.code, 0, r.stderr);
    const takeovers = runs.filter((r) => /StaleLockTakenOver/.test(r.stderr));
    assert.equal(takeovers.length, 1, "exactly one process may take over a dead lock");

    const book = s.read();
    const signed = book.entries.filter((e) => e.status === "signed");
    assert.deepEqual(
      signed.map((e) => e.seq).sort((a, b) => a - b),
      Array.from({ length: N }, (_, i) => i + 1),
    );
    for (const e of signed) {
      const bytes = readFileSync(s.envelope(e.seq));
      assert.equal(JSON.parse(bytes).seq, e.seq);
      assert.equal(keccak256(toHex(bytes)), e.envelopeHash);
    }
    assert.deepEqual(readdirSync(dirname(s.book)), [`${ASSET}.jsonl`]);

    // A command that starts now does not overlap them, so T8 §6 applies again.
    const r = await s.sign();
    assert.equal(r.code, EXIT.BOOK);
    assert.match(r.stderr, /UNPOSTED_SLIP/);
  } finally {
    s.cleanup();
  }
});

test("AC-SB-2: a process killed at any point never leads to a reused number", async () => {
  // Loaded before the command: kills the process right before its KILL_AT-th change on disk.
  const tools = mkdtempSync(resolve(tmpdir(), "qora-kill-"));
  const preload = resolve(tools, "kill.mjs");
  writeFileSync(
    preload,
    `import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
let n = 0;
for (const f of ["linkSync", "unlinkSync", "writeSync", "fsyncSync", "writeFileSync"]) {
  const real = fs[f];
  fs[f] = (...a) => {
    if (typeof a[0] === "number" && a[0] < 3) return real(...a);
    if (++n === Number(process.env.KILL_AT)) process.kill(process.pid, "SIGKILL");
    return real(...a);
  };
}
syncBuiltinESMExports();
process.on("exit", () => console.log("CHANGES=" + n));
`,
  );
  const killable = (s, killAt) =>
    interactive([...s.signArgs, "--yes"], () => {}, ["--import", pathToFileURL(preload).href], {
      KILL_AT: String(killAt),
    });
  const seen = { reserved: 0, signed: 0, nothing: 0, staleLock: 0 };

  async function killAt(point) {
    const s = setup();
    try {
      const killed = await killable(s, point);
      assert.notEqual(killed.code, 0, `point ${point} did not kill the process`);
      const before = s.read(); // readable after every kill
      const used = [...before.bySeq.values()];
      seen[used[0]?.latestStatus ?? "nothing"]++;

      let r = await s.sign();
      if (/StaleLockTakenOver/.test(r.stderr)) seen.staleLock++;
      if (used.length > 0) {
        assert.equal(r.code, EXIT.BOOK, `point ${point}: the open number must stop the next sign`);
        assert.match(r.stderr, /RESERVED_NOT_SIGNED|UNPOSTED_SLIP/);
        r = await s.cli("void", "--asset", ASSET, "--seq", "1", "--reason", "crash");
        assert.equal(r.code, 0, r.stderr);
        r = await s.sign();
      }
      assert.equal(r.code, 0, `point ${point}: ${r.stderr}`);
      const next = used.length > 0 ? 2 : 1;
      assert.equal(s.read().highestSeq, next, `point ${point}`);
      assert.ok(existsSync(s.envelope(next)));
      if (used[0]?.latestStatus === "reserved") assert.ok(!existsSync(s.envelope(1)));
    } finally {
      s.cleanup();
    }
  }

  try {
    emptyChain(); // never changes here, so the runs below can share it
    const probe = setup();
    const whole = await killable(probe, 0);
    probe.cleanup();
    assert.equal(whole.code, 0, whole.stderr);
    const total = Number(/CHANGES=(\d+)/.exec(whole.stdout)[1]);
    const points = Array.from({ length: total }, (_, i) => i + 1);
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let p = points.shift(); p !== undefined; p = points.shift()) await killAt(p);
      }),
    );
    for (const [what, count] of Object.entries(seen)) assert.ok(count > 0, `never saw: ${what}`);
  } finally {
    rmSync(tools, { recursive: true, force: true });
  }
});
