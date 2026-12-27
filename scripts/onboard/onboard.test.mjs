/**
 * T6.1a spec §4, Node side: clause 1 and the envelope checks, the shared metadataHash
 * golden vector, and the dry run. Run with `pnpm test:onboard` (needs `pnpm pq:addon`).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PRACTICE_KEY_SENTENCE, assetRegistryAbi } from "@rwa-vault/types";
import { decodeFunctionData, encodeFunctionResult, keccak256 } from "viem";
import {
  GOLD_LOT_001,
  GOLD_LOT_001_METADATA_HASH,
} from "../../packages/types/dist/__tests__/fixtures.js";
import {
  BAD_SIGNATURE_SENTENCE,
  REPO_ROOT,
  isMain,
  loadAddon,
  metadataHash,
  readCustodianKey,
  signFixtureAttestation,
} from "./lib.mjs";
import { makeFixture } from "./make-fixture-attestation.mjs";

const RUN = resolve(REPO_ROOT, "scripts/onboard/run.mjs");
const NOW = Math.floor(Date.now() / 1000);
const addon = loadAddon();

let server;
let rpcUrl;
let rpcMethods = [];
let chainIdHex = "0x7a69"; // 31337
/** What the fake registry answers, by view name. */
let registry = {};
/** When true, the server closes the connection on a registry read, as a node going down would. */
let registryDown = false;

before(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { id, method, params } = JSON.parse(body);
      rpcMethods.push(method);
      if (registryDown && method === "eth_call") return req.socket.destroy();
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          result:
            method === "eth_chainId"
              ? chainIdHex
              : method === "eth_call"
                ? callRegistry(params[0].data)
                : null,
        }),
      );
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  rpcUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function callRegistry(data) {
  const { functionName } = decodeFunctionData({ abi: assetRegistryAbi, data });
  return encodeFunctionResult({
    abi: assetRegistryAbi,
    functionName,
    result: registry[functionName],
  });
}

/** Makes the fake registry hold what the workspace's envelope says, with `over` on top. */
function admitted(ws, over = {}) {
  const att = JSON.parse(readFileSync(ws.attPath, "utf8"));
  registry = {
    stateOf: 2,
    lastSequenceOf: BigInt(att.seq),
    reserveOf: BigInt(att.reserve),
    valuationTsOf: BigInt(att.valuationTs),
    ...over,
  };
}

/** A temp contracts/ dir with a fixture custodian key and a valid seq-1 envelope. */
async function workspace(slug = "gold-lot-002") {
  const dir = mkdtempSync(resolve(tmpdir(), "onboard-"));
  const { path } = await makeFixture({
    contractsDir: dir,
    addon,
    chainId: 31337,
    chainNow: NOW,
    asset: slug,
    reserve: "999900000000000000000",
    seq: 1,
    ts: "now",
  });
  // A forge stand-in that records how it was called.
  const forge = resolve(dir, "fake-forge.mjs");
  writeFileSync(
    forge,
    `#!/usr/bin/env node\nimport { mkdirSync, writeFileSync } from "node:fs";\nimport { resolve } from "node:path";\n` +
      `writeFileSync(${JSON.stringify(resolve(dir, "forge-call.json"))}, JSON.stringify({ argv: process.argv.slice(2), input: process.env.ONBOARD_INPUT, verified: process.env.ONBOARD_VERIFIED }));\n` +
      `if (process.env.FAKE_FORGE_BROADCAST_JSON) {\n` +
      `  const out = resolve(${JSON.stringify(dir)}, "broadcast/OnboardAsset.s.sol/31337");\n` +
      `  mkdirSync(out, { recursive: true });\n` +
      `  writeFileSync(resolve(out, "run-latest.json"), process.env.FAKE_FORGE_BROADCAST_JSON);\n` +
      `}\n` +
      `if (process.env.FAKE_FORGE_STATUS) console.log("ONBOARD_STATUS=" + process.env.FAKE_FORGE_STATUS);\n` +
      `else console.error("Error: script failed: ProviderNotVerified(0x00)");\n`,
  );
  chmodSync(forge, 0o755);
  mkdirSync(resolve(dir, "deployments"));
  writeFileSync(
    resolve(dir, "deployments/31337.json"),
    JSON.stringify({ assetRegistry: "0xbCF26943C0197d2eE0E5D05c716Be60cc2761508" }),
  );
  const input = {
    ...GOLD_LOT_001,
    assetId: slug,
    valuationBasis: { ...GOLD_LOT_001.valuationBasis, valuationTs: NOW - 60 },
    attestations: [{ path, attestor: "custodian" }],
  };
  const inputPath = resolve(dir, "input.json");
  writeFileSync(inputPath, JSON.stringify(input));
  return { dir, attPath: resolve(dir, path), inputPath, forge };
}

/** @param forgeStatus the ONBOARD_STATUS the stand-in forge prints; null = the script reverted */
function onboard(ws, extraArgs = [], forgeStatus = "MINTED", extraEnv = {}) {
  return new Promise((r) => {
    execFile(
      process.execPath,
      [RUN, ws.inputPath, ...extraArgs],
      {
        env: {
          ...process.env,
          ONBOARD_CONTRACTS_DIR: ws.dir,
          M3_RPC_URL: rpcUrl,
          ONBOARD_FORGE_BIN: ws.forge,
          FAKE_FORGE_STATUS: forgeStatus ?? "",
          ...extraEnv,
        },
      },
      (err, stdout, stderr) => r({ code: err ? err.code : 0, stdout, stderr }),
    );
  });
}

function editEnvelope(ws, edit) {
  const att = JSON.parse(readFileSync(ws.attPath, "utf8"));
  writeFileSync(ws.attPath, JSON.stringify(edit(att)));
}

test("test_OnboardRejectsBadAttestationSig", async () => {
  const ws = await workspace();
  editEnvelope(ws, (a) => ({ ...a, reserve: "999999000000000000000000" })); // tampered after signing
  const r = await onboard(ws);
  assert.equal(r.code, 3);
  assert.match(r.stderr, /BadAttestationSig/);
  assert.ok(r.stderr.includes(BAD_SIGNATURE_SENTENCE), r.stderr);
  rmSync(ws.dir, { recursive: true });
});

test("test_RejectsEnvelopeWithForeignKey", async () => {
  const ws = await workspace();
  const attacker = await addon.keygen("ml-dsa-65");
  const forged = await signFixtureAttestation({
    addon,
    privateKey: attacker.privateKey,
    chainId: 31337,
    assetRef: "gold-lot-002",
    reserve: "999900000000000000000",
    seq: 2,
    valuationTs: NOW,
  });

  // Signed by a key that is not the registered custodian's.
  writeFileSync(ws.attPath, JSON.stringify(forged));
  let r = await onboard(ws);
  assert.equal(r.code, 3);
  assert.ok(r.stderr.includes(BAD_SIGNATURE_SENTENCE), r.stderr);

  // Carrying its own key does not help: the key is never read from the envelope.
  writeFileSync(
    ws.attPath,
    JSON.stringify({ ...forged, publicKey: Buffer.from(attacker.publicKey).toString("base64") }),
  );
  r = await onboard(ws);
  assert.equal(r.code, 3);
  assert.match(r.stderr, /MalformedAttestation: unknown field "publicKey"/);
  rmSync(ws.dir, { recursive: true });
});

test("test_RejectsEnvelopeForOtherChain", async () => {
  const ws = await workspace();
  chainIdHex = "0x66eee"; // 421614
  try {
    const r = await onboard(ws);
    assert.equal(r.code, 3);
    assert.match(r.stderr, /AttestationForOtherChain\(421614, 31337\)/);
  } finally {
    chainIdHex = "0x7a69";
    rmSync(ws.dir, { recursive: true });
  }
});

// AC-T5.3a-4: the practice key is committed, so off the practice chain it must never be trusted.
test("test_PracticeCustodianKeyIsRefusedOffThePracticeChain", async () => {
  const dir = mkdtempSync(resolve(tmpdir(), "qora-practice-key-"));
  try {
    const { publicKey } = await addon.keygen("ml-dsa-65");
    writeFileSync(resolve(dir, "custodian.mldsa65.pub"), publicKey);
    const save = (note) =>
      writeFileSync(
        resolve(dir, "custodian.json"),
        JSON.stringify({ custodianKeyHash: keccak256(publicKey), note }),
      );
    save("DEVNET FIXTURE custodian key");
    assert.equal(readCustodianKey(dir, 31337).length, publicKey.length);
    assert.throws(() => readCustodianKey(dir, 421614), {
      code: "PracticeCustodianKey",
      exitCode: 3,
      message: `PracticeCustodianKey: ${PRACTICE_KEY_SENTENCE}`,
    });
    save("simulated custodian");
    assert.equal(readCustodianKey(dir, 421614).length, publicKey.length);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("test_RejectsEnvelopeForOtherAsset", async () => {
  const ws = await workspace();
  const input = JSON.parse(readFileSync(ws.inputPath, "utf8"));
  writeFileSync(ws.inputPath, JSON.stringify({ ...input, assetId: "gold-lot-777" }));
  const r = await onboard(ws);
  assert.equal(r.code, 3);
  assert.match(r.stderr, /AttestationForOtherAsset\(gold-lot-777, gold-lot-002\)/);
  rmSync(ws.dir, { recursive: true });
});

test("test_RejectsCustodianKeyNotMatchingItsHash", async () => {
  const ws = await workspace();
  const other = await addon.keygen("ml-dsa-65");
  writeFileSync(resolve(ws.dir, ".onboard/custodian.mldsa65.pub"), other.publicKey);
  const r = await onboard(ws);
  assert.equal(r.code, 3);
  assert.match(r.stderr, /CustodianKeyMismatch/);
  rmSync(ws.dir, { recursive: true });
});

test("test_InvalidInputListsEveryIssue", async () => {
  const ws = await workspace();
  const input = JSON.parse(readFileSync(ws.inputPath, "utf8"));
  writeFileSync(ws.inputPath, JSON.stringify({ ...input, fineness: 0, privateKey: "0xabc" }));
  const r = await onboard(ws);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /\/fineness: must be an integer/);
  assert.match(r.stderr, /\/privateKey: unknown field/);
  rmSync(ws.dir, { recursive: true });
});

test("test_MetadataHashGoldenVectorTs", () => {
  assert.equal(metadataHash(GOLD_LOT_001), GOLD_LOT_001_METADATA_HASH);
});

test("test_DryRunSendsNothing", async () => {
  const ws = await workspace();
  rpcMethods = [];
  const r = await onboard(ws);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /DRY RUN: nothing is sent/);
  const call = JSON.parse(readFileSync(resolve(ws.dir, "forge-call.json"), "utf8"));
  assert.ok(!call.argv.includes("--broadcast"), "forge must not get --broadcast");
  assert.ok(!call.argv.includes("--ffi"), "forge must never get --ffi");
  assert.deepEqual(rpcMethods, ["eth_chainId"]);

  const v = JSON.parse(readFileSync(call.verified, "utf8"));
  assert.equal(v.seq, 1);
  assert.equal(v.reserve, "999900000000000000000");
  assert.match(v.envelopeHash, /^0x[0-9a-f]{64}$/);
  assert.match(v.verifier, /^pq-core ml-dsa-65 /);
  rmSync(ws.dir, { recursive: true });
});

test("test_BroadcastIsPassedThrough", async () => {
  const ws = await workspace();
  admitted(ws);
  const r = await onboard(ws, ["--broadcast"]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /registry check: the admitted record is/);
  const call = JSON.parse(readFileSync(resolve(ws.dir, "forge-call.json"), "utf8"));
  assert.ok(call.argv.includes("--broadcast"));
  rmSync(ws.dir, { recursive: true });
});

test("test_RunExitsNonZeroOnScriptRevert", async () => {
  // forge exits 0 when a script reverts; the missing ONBOARD_STATUS line is what counts.
  const ws = await workspace();
  const r = await onboard(ws, ["--broadcast"], null);
  assert.equal(r.code, 4);
  assert.match(r.stderr, /Onboarding stopped/);
  rmSync(ws.dir, { recursive: true });
});

test("test_WaitingForOwnerExitsTwo", async () => {
  const ws = await workspace();
  const r = await onboard(ws, ["--broadcast"], "WAITING_FOR_OWNER");
  assert.equal(r.code, 2);
  rmSync(ws.dir, { recursive: true });
});

test("test_WaitingForSubmitterExitsFive", async () => {
  const ws = await workspace();
  const r = await onboard(ws, ["--broadcast"], "WAITING_FOR_SUBMITTER");
  assert.equal(r.code, 5);
  assert.match(r.stdout, /Waiting for the submitter/);
  rmSync(ws.dir, { recursive: true });
});

test("test_SubmitRunsOnlyTheSubmitEntryPoint", async () => {
  const ws = await workspace();
  const r = await onboard(ws, ["--submit", "--broadcast"], "SUBMITTED");
  assert.equal(r.code, 0, r.stderr);
  const { argv } = JSON.parse(readFileSync(resolve(ws.dir, "forge-call.json"), "utf8"));
  assert.equal(argv[argv.indexOf("--sig") + 1], "submit()");
  rmSync(ws.dir, { recursive: true });
});

test("test_UnknownFlagIsRefused", async () => {
  const ws = await workspace();
  const r = await onboard(ws, ["--brodcast"]);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /usage:/);
  rmSync(ws.dir, { recursive: true });
});

test("test_RegistryMismatchExitsSix", async () => {
  // AC-T5.2-5: the submitter replaced the record between the script's check and the block.
  const ws = await workspace();
  for (const [view, field] of [
    ["lastSequenceOf", "seq"],
    ["reserveOf", "reserve"],
    ["valuationTsOf", "valuationTs"],
  ]) {
    admitted(ws, { [view]: 12345n });
    const r = await onboard(ws, ["--broadcast"]);
    assert.equal(r.code, 6, r.stderr);
    assert.ok(r.stderr.includes(`AttestationMismatch(${field})`), r.stderr);
  }
  rmSync(ws.dir, { recursive: true });
});

test("test_MainGuardMatchesNodeUrls", () => {
  // On Windows `file://${path}` never equals import.meta.url, so the commands did nothing.
  assert.ok(isMain(pathToFileURL(RUN).href, RUN));
  assert.ok(!isMain(pathToFileURL(RUN).href, resolve(REPO_ROOT, "scripts/onboard/lib.mjs")));
  assert.ok(!isMain(pathToFileURL(RUN).href, undefined));
});

test("test_NoKeyMaterialCommitted", () => {
  // AC-T5-4, widened to contracts/.onboard/ (T6.1a ruling 9): nothing there is tracked, and
  // no tracked file under contracts/script holds a key. A 32-byte value is allowed only as
  // custodian.json's custodianKeyHash, which is a hash of the public key.
  const tracked = (dir) =>
    new Promise((r, j) =>
      execFile("git", ["ls-files", dir], { cwd: REPO_ROOT }, (e, out) =>
        e ? j(e) : r(out.split("\n").filter(Boolean)),
      ),
    );
  return Promise.all([tracked("contracts/.onboard"), tracked("contracts/script")]).then(
    ([onboard, script]) => {
      assert.deepEqual(onboard, []);
      for (const f of script) {
        const text = readFileSync(resolve(REPO_ROOT, f), "latin1");
        for (const line of text.split("\n")) {
          if (/"custodianKeyHash": "0x[0-9a-f]{64}"/.test(line)) continue;
          assert.ok(!/PRIVATE_KEY|0x[0-9a-f]{64}/.test(line), `${f}: ${line.slice(0, 80)}`);
        }
      }
    },
  );
});

test("test_FixtureKeyIsDevnetOnly", async () => {
  // Off anvil the devnet key in .onboard/ is ignored; only the committed key counts.
  const ws = await workspace();
  editEnvelope(ws, (a) => ({ ...a, chainId: 421614 }));
  chainIdHex = "0x66eee";
  try {
    const r = await onboard(ws);
    assert.equal(r.code, 3);
    assert.match(r.stderr, /CustodianKeyMissing: no custodian key at .*script[\\/]input/);
  } finally {
    chainIdHex = "0x7a69";
    rmSync(ws.dir, { recursive: true });
  }
});

test("test_FixtureGeneratorLeavesTrackedFilesAlone", async () => {
  const ws = await workspace();
  assert.ok(!existsSync(resolve(ws.dir, "script/input")), "nothing written outside .onboard/");
  assert.match(ws.attPath, /[\\/]\.onboard[\\/]gold-lot-002\.seq1\.att\.json$/);
  rmSync(ws.dir, { recursive: true });
});

test("test_ScriptUsesSharedRecipesAndSentences", async () => {
  // T6.1b point 6: the script and the page import one module, so they cannot drift.
  const types = await import("@rwa-vault/types");
  const lib = await import("./lib.mjs");
  assert.equal(lib.BAD_SIGNATURE_SENTENCE, types.BAD_ATTESTATION_SIG_SENTENCE);
  assert.equal(lib.metadataHash, types.metadataHash);
  assert.equal(lib.attestationMessage, types.attestationMessage);
  assert.equal(lib.assetIdOf, types.assetIdOf);
});

test("test_PartialBroadcastFailureListsReceiptsAndDoesNotSayNothingWasSent", async () => {
  const ws = await workspace();
  admitted(ws, { stateOf: 1 }); // PENDING
  const h1 = "0x" + "11".repeat(32);
  const h2 = "0x" + "22".repeat(32);
  const broadcastJson = JSON.stringify({
    transactions: [
      { hash: h1, function: "register(bytes32,bytes32,string)" },
      { hash: h2, function: "setTokenFor(bytes32,address)" },
      { hash: "0x" + "33".repeat(32), function: "submitAttestation(...)" },
    ],
    receipts: [{ transactionHash: h1 }, { transactionHash: h2 }],
  });
  const r = await onboard(ws, ["--broadcast"], null, {
    FAKE_FORGE_BROADCAST_JSON: broadcastJson,
  });
  assert.equal(r.code, 4);
  assert.match(r.stdout, new RegExp(h1));
  assert.match(r.stdout, new RegExp(h2));
  // The third has a hash but no receipt: sent, and it may still be mined.
  assert.match(r.stdout, new RegExp("0x" + "33".repeat(32) + ".*sent, not confirmed"));
  assert.doesNotMatch(r.stdout, new RegExp(h1 + ".*not confirmed"));
  assert.match(r.stderr, /Stopped part-way; re-run to continue/);
  assert.doesNotMatch(r.stderr, /Nothing was sent/);
  rmSync(ws.dir, { recursive: true });
});

test("test_SentButUnminedTransactionIsNotReportedAsNothingSent", async () => {
  // DBG-04, last case: mining is off, so forge has a hash and no receipt when it gives up.
  const ws = await workspace();
  admitted(ws, { stateOf: 0 });
  const h1 = "0x" + "44".repeat(32);
  const unsent = { hash: null, function: "setTokenFor(bytes32,address)" };
  const register = { hash: h1, function: "register(bytes32,bytes32,string)" };
  let r = await onboard(ws, ["--broadcast"], null, {
    FAKE_FORGE_BROADCAST_JSON: JSON.stringify({ transactions: [register, unsent], receipts: [] }),
  });
  assert.equal(r.code, 4);
  assert.doesNotMatch(r.stderr, /Nothing was sent/);
  assert.match(r.stdout, new RegExp(`${h1}.*sent, not confirmed`));
  assert.doesNotMatch(r.stdout, /setTokenFor/);
  assert.match(r.stderr, /Wait until the unconfirmed/);

  // No hash at all: nothing left this machine. A dry run says so too.
  r = await onboard(ws, ["--broadcast"], null, {
    FAKE_FORGE_BROADCAST_JSON: JSON.stringify({ transactions: [unsent], receipts: [] }),
  });
  assert.match(r.stderr, /Nothing was sent/);
  r = await onboard(ws, [], null);
  assert.equal(r.code, 4);
  assert.match(r.stderr, /Nothing was sent/);
  rmSync(ws.dir, { recursive: true });
});

test("test_PartialBroadcastFailureChecksRegistryWhenLive", async () => {
  const ws = await workspace();
  const h1 = "0x" + "aa".repeat(32);
  const broadcastJson = JSON.stringify({
    transactions: [{ hash: h1, function: "admit(bytes32,uint256)" }],
    receipts: [{ transactionHash: h1 }],
  });

  // LIVE with wrong reserve -> exits 6 (AttestationMismatch)
  admitted(ws, { stateOf: 2, reserveOf: 12345n });
  let r = await onboard(ws, ["--broadcast"], null, {
    FAKE_FORGE_BROADCAST_JSON: broadcastJson,
  });
  assert.equal(r.code, 6, r.stderr);
  assert.match(r.stderr, /AttestationMismatch\(reserve\)/);
  assert.match(r.stderr, /Stopped part-way; re-run to continue/);

  // LIVE with matching record -> runs checkRegistry and exits 4
  admitted(ws, { stateOf: 2 });
  r = await onboard(ws, ["--broadcast"], null, {
    FAKE_FORGE_BROADCAST_JSON: broadcastJson,
  });
  assert.equal(r.code, 4);
  assert.match(r.stdout, /registry check: the admitted record is/);
  rmSync(ws.dir, { recursive: true });
});

test("test_UnreachableRpcIsNamedAndSendsNothing", async () => {
  // DBG-16. Port 9 is refused; the key stands for one a real RPC URL would carry.
  const ws = await workspace();
  const r = await onboard(ws, ["--broadcast"], "MINTED", {
    M3_RPC_URL: "http://127.0.0.1:9/v2/SECRETKEY",
  });
  assert.equal(r.code, 7, r.stderr);
  assert.match(r.stderr, /^RpcUnreachable: the RPC at http:\/\/127\.0\.0\.1:9\/… did not answer/);
  assert.match(r.stderr, /Nothing was sent/);
  assert.doesNotMatch(r.stdout + r.stderr, /SECRETKEY|\n\s+at /);
  assert.equal(existsSync(resolve(ws.dir, "forge-call.json")), false);
  rmSync(ws.dir, { recursive: true });
});

test("test_RpcLostAfterSendingDoesNotSayNothingWasSent", async () => {
  const ws = await workspace();
  admitted(ws);
  const h1 = "0x" + "55".repeat(32);
  const sent = {
    FAKE_FORGE_BROADCAST_JSON: JSON.stringify({
      transactions: [{ hash: h1, function: "admit(bytes32,uint256)" }],
      receipts: [{ transactionHash: h1 }],
    }),
  };
  registryDown = true;
  try {
    // Once after a finished run, once after forge stopped part-way.
    for (const status of ["MINTED", null]) {
      const r = await onboard(ws, ["--broadcast"], status, sent);
      assert.equal(r.code, 7, r.stderr);
      assert.match(r.stdout, new RegExp(h1));
      assert.match(r.stderr, /RpcUnreachable: .*were sent, but the registry was not checked/);
      assert.doesNotMatch(r.stderr, /Nothing was sent|\n\s+at /);
    }
  } finally {
    registryDown = false;
  }
  rmSync(ws.dir, { recursive: true });
});

test("test_DryRunWaitingForOwnerDoesNotPointToOwnerCallsFile", async () => {
  const ws = await workspace();
  const r = await onboard(ws, [], "WAITING_FOR_OWNER");
  assert.equal(r.code, 2);
  assert.doesNotMatch(r.stdout, /The call to sign is in/);
  assert.match(r.stdout, /owner-calls\.json was not written/);
  rmSync(ws.dir, { recursive: true });
});
