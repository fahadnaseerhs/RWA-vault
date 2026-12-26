#!/usr/bin/env node
/**
 * T8.3 & T8.4 custodian CLI (`Specs/T8 - Custodian Attestation Portal Spec.md` §3–§5, §7–§9).
 *
 * Commands:
 *   custodian keygen [--dir <path>]
 *   custodian sign   --asset <slug> --gross <wei> --fineness <1..10000> [--dir <path>]
 *                    [--out <file>] [--lot-file <input.json>] [--rpc-url <url>]
 *                    [--deployments <file>] [--yes]
 *   custodian void   --asset <slug> --seq <n> [--reason <text>] [--dir <path>]
 *                    [--rpc-url <url>] [--deployments <file>]
 *   custodian ack    --asset <slug> --seq <n> --reason <text> [--dir <path>]
 *                    [--rpc-url <url>] [--deployments <file>]
 *   custodian verify <file> [--pub <dir>] [--chain-id <id>] [--asset <slug>] [--rpc-url <url>]
 *   custodian book   <asset> [--dir <path>] [--rpc-url <url>] [--deployments <file>] [--rebuild]
 *
 * Reuses the ML-DSA-65 verifier in `scripts/onboard/lib.mjs` (no second verifier).
 * Does NOT accept `--seq` or `--reserve` on `sign`: the slip book owns `seq` and fine grams
 * are computed from `--gross` and `--fineness`, rounded DOWN (T0.7 §6).
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import {
  MAX_ASSET_ID_LENGTH,
  PATTERNS,
  assetRegistryAbi,
  custodianAttestationSourceAbi,
} from "@rwa-vault/types";
import { createPublicClient, http, keccak256, parseAbiItem, toHex } from "viem";
import {
  OnboardError,
  REPO_ROOT,
  assetIdOf,
  custodianKeyDir,
  isMain,
  loadAddon,
  parseAttestation,
  readCustodianKey,
  rpc,
  signFixtureAttestation,
  verifyAttestation,
} from "../onboard/lib.mjs";
import {
  CustodianError,
  EXIT,
  SIMULATED_CUSTODIAN_BANNER,
  appendBookEntry,
  ZERO_HASH,
  bookPath,
  computeFineReserve,
  readAndVerifyBook,
  rebuildBookFromEvents,
  reconcileBookWithChain,
} from "./book.mjs";
import { acquireBookLock } from "./book-lock.mjs";
import { withRpc } from "./rpc-errors.mjs";

const ML_DSA_65_PUB_BYTES = 1952;
const ML_DSA_65_PRIV_BYTES = 4032;
const ASSET_ID_RE = new RegExp(PATTERNS.assetId, "u");
const ATTESTATION_SUBMITTED_EVENT = parseAbiItem(
  "event AttestationSubmitted(bytes32 indexed assetId, uint64 seq, uint256 reserve, uint64 valuationTs, bytes32 envelopeHash, address indexed submitter)",
);
export const MAX_LOG_BLOCK_RANGE = 10_000_000n;

/**
 * Resolves the real path of `target`, walking up to the nearest existing ancestor so symlinks
 * or junctions pointing into the repo are caught even when `target` does not exist yet.
 */
function resolveReal(target) {
  let cur = resolve(target);
  const tail = [];
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    tail.unshift(cur.slice(parent.length).replace(/^[\\/]+/, ""));
    cur = parent;
  }
  const base = existsSync(cur) ? realpathSync(cur) : cur;
  return tail.length > 0 ? resolve(base, ...tail) : base;
}

/**
 * Throws `KeyPathInsideRepo` if `targetPath` is inside or equal to `repoRoot` (AC-T8-2).
 */
export function assertOutsideRepo(targetPath, repoRoot = REPO_ROOT) {
  const norm = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  const realTarget = norm(resolveReal(targetPath));
  const realRepo = norm(resolveReal(repoRoot));
  const rel = relative(realRepo, realTarget);
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) {
    throw new CustodianError(
      "KeyPathInsideRepo",
      EXIT.KEY,
      `custodian key path (${targetPath}) must be outside the git repository (${repoRoot})`,
    );
  }
}

function defaultCustodianDir(env) {
  return resolve(env.M3_CUSTODIAN_DIR ?? resolve(homedir(), ".qora-custodian"));
}

function defaultContractsDir(env) {
  return resolve(env.ONBOARD_CONTRACTS_DIR ?? resolve(REPO_ROOT, "contracts"));
}

function parseFlags(argv, { value = [], bool = [] } = {}) {
  const valueSet = new Set(value);
  const boolSet = new Set(bool);
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    if (eq !== -1) {
      const k = arg.slice(2, eq);
      const v = arg.slice(eq + 1);
      if (boolSet.has(k)) {
        throw new CustodianError(
          "InvalidFlagValue",
          EXIT.INPUT,
          `flag --${k} does not take a value`,
        );
      }
      if (!valueSet.has(k)) {
        throw new CustodianError("UnknownFlag", EXIT.INPUT, `unknown flag --${k}`);
      }
      if (v.length === 0) {
        throw new CustodianError("MissingFlagValue", EXIT.INPUT, `flag --${k} requires a value`);
      }
      flags[k] = v;
      continue;
    }
    const k = arg.slice(2);
    if (boolSet.has(k)) {
      flags[k] = true;
    } else if (valueSet.has(k)) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith("--")) {
        throw new CustodianError("MissingFlagValue", EXIT.INPUT, `flag --${k} requires a value`);
      }
      flags[k] = argv[++i];
    } else {
      throw new CustodianError("UnknownFlag", EXIT.INPUT, `unknown flag --${k}`);
    }
  }
  return { flags, positionals };
}

async function assertContractDeployed(client, address, name, chainId) {
  const code = await client.getCode({ address });
  if (!code || code === "0x") {
    throw new CustodianError(
      "DeploymentNotOnChain",
      EXIT.CHAIN,
      `${name} (${address}) has no code on chain ${chainId}; redeploy or pass the right --deployments file`,
    );
  }
}

export async function fetchAttestationLogs(
  client,
  address,
  assetId,
  fromBlock,
  toBlock,
  maxRange = MAX_LOG_BLOCK_RANGE,
) {
  const logs = [];
  for (let start = fromBlock; start <= toBlock; start += maxRange) {
    const end = start + maxRange - 1n < toBlock ? start + maxRange - 1n : toBlock;
    const chunk = await client.getLogs({
      address,
      event: ATTESTATION_SUBMITTED_EVENT,
      args: { assetId },
      fromBlock: start,
      toBlock: end,
    });
    logs.push(...chunk);
  }
  return logs;
}

function rejectForbiddenSignFlags(argv) {
  for (const arg of argv) {
    if (
      arg === "--seq" ||
      arg.startsWith("--seq=") ||
      arg === "--reserve" ||
      arg.startsWith("--reserve=")
    ) {
      const name = arg.split("=")[0];
      throw new CustodianError(
        "FlagForbidden",
        EXIT.INPUT,
        `${name} is not accepted: the slip book owns seq, and fine reserve is derived from --gross and --fineness (rounded down)`,
      );
    }
  }
}

function assertValidAssetRef(assetRef) {
  if (
    typeof assetRef !== "string" ||
    assetRef.length === 0 ||
    assetRef.length > MAX_ASSET_ID_LENGTH ||
    !ASSET_ID_RE.test(assetRef)
  ) {
    throw new CustodianError(
      "InvalidAssetId",
      EXIT.INPUT,
      `asset "${assetRef}" must match ${PATTERNS.assetId} and be at most ${MAX_ASSET_ID_LENGTH} characters`,
    );
  }
}

function readDeployment(deploymentsFlag, contractsDir, chainId) {
  const p = deploymentsFlag
    ? resolve(deploymentsFlag)
    : resolve(contractsDir, "deployments", `${chainId}.json`);
  if (!existsSync(p)) {
    throw new CustodianError(
      "DeploymentMissing",
      EXIT.CHAIN,
      `no deployment file found at ${p} for chain ${chainId}`,
    );
  }
  return JSON.parse(readFileSync(p, "utf8"));
}

function readChainState(rpcUrl, deploymentsFlag, contractsDir, assetId) {
  return withRpc(rpcUrl, () => fetchChainState(rpcUrl, deploymentsFlag, contractsDir, assetId));
}

async function fetchChainState(rpcUrl, deploymentsFlag, contractsDir, assetId) {
  const chainId = Number(await rpc(rpcUrl, "eth_chainId"));
  const block = await rpc(rpcUrl, "eth_getBlockByNumber", ["latest", false]);
  const chainNow = Number(BigInt(block.timestamp));
  const latestBlock = BigInt(block.number);
  const dep = readDeployment(deploymentsFlag, contractsDir, chainId);
  const client = createPublicClient({ transport: http(rpcUrl) });

  await Promise.all([
    assertContractDeployed(client, dep.assetRegistry, "AssetRegistry", chainId),
    assertContractDeployed(client, dep.attestationSource, "CustodianAttestationSource", chainId),
  ]);

  const [state, registrySeq, registryReserve, sourceLatest, sourceEnvelopeHash] = await Promise.all(
    [
      client.readContract({
        address: dep.assetRegistry,
        abi: assetRegistryAbi,
        functionName: "stateOf",
        args: [assetId],
      }),
      client.readContract({
        address: dep.assetRegistry,
        abi: assetRegistryAbi,
        functionName: "lastSequenceOf",
        args: [assetId],
      }),
      client.readContract({
        address: dep.assetRegistry,
        abi: assetRegistryAbi,
        functionName: "reserveOf",
        args: [assetId],
      }),
      client.readContract({
        address: dep.attestationSource,
        abi: custodianAttestationSourceAbi,
        functionName: "latest",
        args: [assetId],
      }),
      client.readContract({
        address: dep.attestationSource,
        abi: custodianAttestationSourceAbi,
        functionName: "envelopeHashOf",
        args: [assetId],
      }),
    ],
  );

  return {
    chainId,
    chainNow,
    latestBlock,
    dep,
    client,
    state: Number(state),
    registrySeq: Number(registrySeq),
    registryReserve: BigInt(registryReserve),
    sourceSeq: Number(sourceLatest.seq),
    sourceReserve: BigInt(sourceLatest.reserve),
    sourceValuationTs: Number(sourceLatest.valuationTs),
    sourceEnvelopeHash,
  };
}

function isLotKnown(dir, assetRef, chainState, book, lotFile) {
  if (chainState.state !== 0) return true;
  if (book.exists && book.entries.length > 0) return true;
  const lotsPath = resolve(dir, "lots.json");
  if (existsSync(lotsPath)) {
    const lots = JSON.parse(readFileSync(lotsPath, "utf8"));
    if (Array.isArray(lots) && lots.includes(assetRef)) return true;
  }
  if (lotFile) {
    const p = resolve(lotFile);
    if (!existsSync(p)) {
      throw new CustodianError("LotFileMissing", EXIT.INPUT, `lot file not found: ${p}`);
    }
    const parsed = JSON.parse(readFileSync(p, "utf8"));
    if (parsed.assetId === assetRef) return true;
    throw new CustodianError(
      "UnknownAsset",
      EXIT.INPUT,
      `lot file assetId "${parsed.assetId}" does not match --asset "${assetRef}"`,
    );
  }
  return false;
}

/**
 * Asks on the terminal. One reader serves every question of a command, so an answer that arrives
 * early is not lost; end of input counts as "no".
 */
function openPrompt() {
  const rl = createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  return {
    async confirm(question) {
      process.stdout.write(question);
      const { value, done } = await lines.next();
      return !done && value.trim() === "yes";
    },
    close: () => rl.close(),
  };
}

async function cmdKeygen(argv, env) {
  const { flags } = parseFlags(argv, { value: ["dir"] });
  const dir = flags.dir ? resolve(flags.dir) : defaultCustodianDir(env);
  assertOutsideRepo(dir);

  const keyPath = resolve(dir, "custodian.mldsa65.key");
  const pubPath = resolve(dir, "custodian.mldsa65.pub");
  const cfgPath = resolve(dir, "custodian.json");
  if (existsSync(keyPath) || existsSync(pubPath)) {
    throw new CustodianError(
      "KeyAlreadyExists",
      EXIT.KEY,
      `custodian key already exists in ${dir}; refusing to overwrite`,
    );
  }

  const addon = loadAddon(env.PQ_CORE_ADDON);
  const kp = await addon.keygen("ml-dsa-65");
  if (
    kp.publicKey.length !== ML_DSA_65_PUB_BYTES ||
    kp.privateKey.length !== ML_DSA_65_PRIV_BYTES
  ) {
    throw new CustodianError(
      "UnexpectedKeySize",
      EXIT.KEY,
      `expected ML-DSA-65 sizes (${ML_DSA_65_PUB_BYTES}/${ML_DSA_65_PRIV_BYTES}), got ${kp.publicKey.length}/${kp.privateKey.length}`,
    );
  }

  mkdirSync(dir, { recursive: true });
  writeFileSync(keyPath, kp.privateKey, { mode: 0o600 });
  writeFileSync(pubPath, kp.publicKey);
  const hash = keccak256(kp.publicKey);
  writeFileSync(
    cfgPath,
    JSON.stringify(
      {
        algorithm: "ML-DSA-65",
        custodianKeyHash: hash,
        note: "MS1 simulated custodian key",
      },
      null,
      2,
    ) + "\n",
  );

  console.log(`public key:       ${pubPath}`);
  console.log(`custodian config: ${cfgPath}`);
  console.log(`custodianKeyHash: ${hash}`);
  if (process.platform === "win32") {
    console.log(
      "WARNING (Windows): file mode 0600 is not enforced on Windows. Keep this folder restricted to your user account only.",
    );
  }
  return EXIT.OK;
}

async function cmdSign(argv, env) {
  rejectForbiddenSignFlags(argv);
  const { flags } = parseFlags(argv, {
    value: ["asset", "gross", "fineness", "dir", "out", "lot-file", "rpc-url", "deployments"],
    bool: ["yes"],
  });
  if (flags.asset === undefined) {
    throw new CustodianError("MissingFlag", EXIT.INPUT, "missing required flag --asset");
  }
  if (flags.gross === undefined) {
    throw new CustodianError("MissingFlag", EXIT.INPUT, "missing required flag --gross");
  }
  if (flags.fineness === undefined) {
    throw new CustodianError("MissingFlag", EXIT.INPUT, "missing required flag --fineness");
  }

  const assetRef = String(flags.asset);
  assertValidAssetRef(assetRef);

  const finenessNum = Number(flags.fineness);
  if (!/^(0|[1-9][0-9]*)$/.test(String(flags.fineness)) || !Number.isInteger(finenessNum)) {
    throw new CustodianError(
      "InvalidFineness",
      EXIT.INPUT,
      "fineness must be an integer from 1 to 10000 (parts per 10,000; 999.9 fine = 9999)",
    );
  }
  const reserve = computeFineReserve(String(flags.gross), finenessNum);

  const dir = flags.dir ? resolve(flags.dir) : defaultCustodianDir(env);
  assertOutsideRepo(dir);
  const keyPath = resolve(dir, "custodian.mldsa65.key");
  if (!existsSync(keyPath)) {
    throw new CustodianError(
      "KeyMissing",
      EXIT.KEY,
      `no custodian private key at ${keyPath}; run \`m3:custodian keygen\` first`,
    );
  }

  const bPath = bookPath(dir, assetRef);
  const book = readAndVerifyBook(bPath, assetRef);

  const rpcUrl = flags["rpc-url"] ?? env.M3_RPC_URL ?? "http://127.0.0.1:8545";
  const contractsDir = defaultContractsDir(env);
  const assetId = assetIdOf(assetRef);
  const chain = await readChainState(rpcUrl, flags.deployments, contractsDir, assetId);

  if (!isLotKnown(dir, assetRef, chain, book, flags["lot-file"])) {
    throw new CustodianError(
      "UnknownAsset",
      EXIT.INPUT,
      `asset "${assetRef}" is not registered on chain, has no slip book, and is not listed in lots.json or --lot-file`,
    );
  }

  const first = reconcileBookWithChain(book, chain);
  if (!first.canSign) {
    throw new CustodianError(first.status, EXIT.BOOK, first.reason);
  }

  const envelopePath = (seq) =>
    flags.out ? resolve(flags.out) : resolve(dir, "envelopes", `${assetRef}.seq${seq}.att.json`);
  const refuseExistingEnvelope = (seq) => {
    if (existsSync(envelopePath(seq))) {
      throw new CustodianError(
        "EnvelopeAlreadyExists",
        EXIT.INPUT,
        `envelope file already exists at ${envelopePath(seq)}; refusing to overwrite`,
      );
    }
  };
  const printSummary = (rec, state) => {
    console.log("--- SLIP SUMMARY ---");
    console.log(`asset:            ${assetRef}`);
    console.log(`chainId:          ${state.chainId}`);
    console.log(`grossWeight:      ${flags.gross}`);
    console.log(`fineness:         ${finenessNum} / 10000`);
    console.log(`fine reserve:     ${reserve.toString()} (rounded down)`);
    console.log(
      `next seq:         ${rec.nextSeq} (book B=${rec.B}, chain C=${rec.C}, ${rec.status})`,
    );
    console.log(`valuationTs:      ${state.chainNow}`);
    console.log(`chain seq:        ${state.registrySeq}`);
    console.log(`chain reserve:    ${state.registryReserve.toString()}`);
  };

  // Loaded before a number is reserved, so a missing addon or key does not use one up.
  const addon = loadAddon(env.PQ_CORE_ADDON);
  const privateKey = readFileSync(keyPath);

  refuseExistingEnvelope(first.nextSeq);
  printSummary(first, chain);

  // `shown` is what the person has on screen; only that is ever signed.
  let shown = { seq: first.nextSeq, chainId: chain.chainId, valuationTs: chain.chainNow };
  let reserved = false;
  const prompt = flags.yes ? undefined : openPrompt();
  try {
    while (!reserved) {
      if (prompt && !(await prompt.confirm('Type "yes" to sign this slip: '))) {
        console.log("Aborted; nothing was signed or written.");
        return EXIT.ABORTED;
      }
      // The lock covers one look at the book and the chain and one line, never the question above.
      const lock = acquireBookLock(bPath);
      try {
        const nowBook = readAndVerifyBook(bPath, assetRef);
        const nowChain = await readChainState(rpcUrl, flags.deployments, contractsDir, assetId);
        const now = reconcileBookWithChain(nowBook, nowChain, { startedAt: first.B });
        if (!now.canSign) {
          throw new CustodianError(now.status, EXIT.BOOK, now.reason);
        }
        refuseExistingEnvelope(now.nextSeq);
        if (now.nextSeq !== shown.seq || nowChain.chainId !== shown.chainId) {
          console.log(
            `Slip ${shown.seq} is no longer the next one; the next number is ${now.nextSeq}.`,
          );
          printSummary(now, nowChain);
          shown = {
            seq: now.nextSeq,
            chainId: nowChain.chainId,
            valuationTs: nowChain.chainNow,
          };
          if (prompt) continue; // releases the lock, then asks again
        }
        appendBookEntry(
          bPath,
          {
            seq: shown.seq,
            reserve: reserve.toString(),
            valuationTs: shown.valuationTs,
            envelopeHash: ZERO_HASH,
            status: "reserved",
          },
          assetRef,
          lock,
        );
        reserved = true;
      } finally {
        lock.release();
      }
    }
  } finally {
    prompt?.close();
  }

  const { seq: nextSeq, valuationTs } = shown;
  const outPath = envelopePath(nextSeq);
  let att;
  try {
    att = await signFixtureAttestation({
      addon,
      privateKey,
      chainId: shown.chainId,
      assetRef,
      reserve: reserve.toString(),
      seq: nextSeq,
      valuationTs,
    });
  } catch (e) {
    throw new CustodianError(
      "SigningFailed",
      EXIT.KEY,
      `seq ${nextSeq} was reserved but could not be signed; void it before signing again: ${e.message}`,
    );
  }
  const attBytes = Buffer.from(JSON.stringify(att, null, 2) + "\n", "utf8");
  const envelopeHash = keccak256(toHex(attBytes));

  appendBookEntry(
    bPath,
    {
      seq: nextSeq,
      reserve: reserve.toString(),
      valuationTs,
      envelopeHash,
      status: "signed",
    },
    assetRef,
  );

  try {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, attBytes, { flag: "wx" });
  } catch (e) {
    throw new CustodianError(
      "EnvelopeWriteFailed",
      EXIT.INPUT,
      `failed to write envelope ${outPath} (seq ${nextSeq} was recorded in the slip book; void it before signing again): ${e.message}`,
    );
  }

  console.log("--- SIGNED RECEIPT ---");
  console.log(`envelope:         ${outPath}`);
  console.log(`slip book:        ${bPath}`);
  console.log(`asset:            ${assetRef}`);
  console.log(`seq:              ${nextSeq}`);
  console.log(`reserve:          ${reserve.toString()}`);
  console.log(`valuationTs:      ${valuationTs}`);
  console.log(`envelopeHash:     ${envelopeHash}`);
  return EXIT.OK;
}

async function cmdVoid(argv, env) {
  const { flags } = parseFlags(argv, {
    value: ["asset", "seq", "reason", "dir", "rpc-url", "deployments"],
  });
  if (flags.asset === undefined || flags.seq === undefined) {
    throw new CustodianError(
      "MissingFlag",
      EXIT.INPUT,
      "usage: void --asset <slug> --seq <n> [--reason <text>] [--dir <path>] [--rpc-url <url>] [--deployments <file>]",
    );
  }
  const assetRef = String(flags.asset);
  assertValidAssetRef(assetRef);
  const seq = Number(flags.seq);
  if (!Number.isSafeInteger(seq) || seq < 1) {
    throw new CustodianError("InvalidSequence", EXIT.INPUT, "--seq must be a positive integer");
  }
  const dir = flags.dir ? resolve(flags.dir) : defaultCustodianDir(env);
  const bPath = bookPath(dir, assetRef);
  const lock = acquireBookLock(bPath);
  try {
    const rec = requireSlip(readAndVerifyBook(bPath, assetRef), seq, bPath);
    if (rec.latestStatus !== "signed" && rec.latestStatus !== "reserved") {
      throw new CustodianError(
        "CannotVoidSlip",
        EXIT.BOOK,
        `seq ${seq} has status "${rec.latestStatus}"; only an unposted "signed" slip or a "reserved" number can be voided`,
      );
    }
    const chain = await readChainState(
      flags["rpc-url"] ?? env.M3_RPC_URL ?? "http://127.0.0.1:8545",
      flags.deployments,
      defaultContractsDir(env),
      assetIdOf(assetRef),
    );
    if (Math.max(chain.sourceSeq, chain.registrySeq) >= seq) {
      throw new CustodianError(
        "CannotVoidSlip",
        EXIT.BOOK,
        `chain is already at or past seq ${seq} (source=${chain.sourceSeq}, registry=${chain.registrySeq})`,
      );
    }
    appendStatus(bPath, rec, "void", flags.reason, lock);
  } finally {
    lock.release();
  }
  console.log(`voided seq ${seq} for ${assetRef} in ${bPath} (the number will not be reused)`);
  return EXIT.OK;
}

function requireSlip(book, seq, bPath) {
  const rec = book.bySeq.get(seq);
  if (!rec) {
    throw new CustodianError(
      "UnknownSequence",
      EXIT.BOOK,
      `seq ${seq} is not in slip book ${bPath}`,
    );
  }
  return rec;
}

/** A new line for the slip `rec` that changes only its status. */
function appendStatus(bPath, rec, status, reason, lock) {
  appendBookEntry(
    bPath,
    {
      seq: rec.seq,
      reserve: rec.reserve,
      valuationTs: rec.valuationTs,
      envelopeHash: rec.envelopeHash,
      status,
      ...(reason ? { reason: String(reason) } : {}),
    },
    rec.assetRef,
    lock,
  );
}

/** Q35, AC-T8-12: records that a person has looked at a cancelled slip that is on chain. */
async function cmdAck(argv, env) {
  const { flags } = parseFlags(argv, {
    value: ["asset", "seq", "reason", "dir", "rpc-url", "deployments"],
  });
  if (flags.asset === undefined || flags.seq === undefined || !flags.reason?.trim()) {
    throw new CustodianError(
      "MissingFlag",
      EXIT.INPUT,
      "usage: ack --asset <slug> --seq <n> --reason <text> [--dir <path>] [--rpc-url <url>] [--deployments <file>]",
    );
  }
  const assetRef = String(flags.asset);
  assertValidAssetRef(assetRef);
  const seq = Number(flags.seq);
  if (!Number.isSafeInteger(seq) || seq < 1) {
    throw new CustodianError("InvalidSequence", EXIT.INPUT, "--seq must be a positive integer");
  }
  const dir = flags.dir ? resolve(flags.dir) : defaultCustodianDir(env);
  const bPath = bookPath(dir, assetRef);
  const lock = acquireBookLock(bPath);
  try {
    const book = readAndVerifyBook(bPath, assetRef);
    const rec = requireSlip(book, seq, bPath);
    const chain = await readChainState(
      flags["rpc-url"] ?? env.M3_RPC_URL ?? "http://127.0.0.1:8545",
      flags.deployments,
      defaultContractsDir(env),
      assetIdOf(assetRef),
    );
    const state = reconcileBookWithChain(book, chain);
    if (state.status !== "VOID_SLIP_ON_CHAIN" || state.voidSeq !== seq) {
      throw new CustodianError(
        "NothingToAcknowledge",
        EXIT.BOOK,
        `seq ${seq} is not a void slip that the chain holds as its latest (book status "${rec.latestStatus}", check: ${state.status}); nothing was written`,
      );
    }
    console.log(state.reason);
    appendStatus(bPath, rec, "acknowledged", flags.reason, lock);
  } finally {
    lock.release();
  }
  console.log(
    `acknowledged seq ${seq} for ${assetRef} in ${bPath}. Now weigh the lot and sign the next slip with the true weight.`,
  );
  return EXIT.OK;
}

async function cmdVerify(argv, env) {
  const { flags, positionals } = parseFlags(argv, {
    value: ["pub", "chain-id", "asset", "rpc-url"],
  });
  if (positionals.length !== 1) {
    throw new CustodianError(
      "MissingArg",
      EXIT.INPUT,
      "usage: verify <file> [--pub <dir>] [--chain-id <id>] [--asset <slug>] [--rpc-url <url>]",
    );
  }
  const filePath = resolve(env.INIT_CWD ?? process.cwd(), positionals[0]);
  if (!existsSync(filePath)) {
    throw new CustodianError(
      "EnvelopeMissing",
      EXIT.INPUT,
      `attestation file not found: ${filePath}`,
    );
  }
  const attBytes = readFileSync(filePath);
  const parsed = parseAttestation(attBytes);
  const rpcUrl = flags["rpc-url"] ?? env.M3_RPC_URL;
  const chainId =
    flags["chain-id"] !== undefined
      ? Number(flags["chain-id"])
      : rpcUrl
        ? Number(await withRpc(rpcUrl, () => rpc(rpcUrl, "eth_chainId")))
        : parsed.chainId;
  const inputAssetRef = flags.asset !== undefined ? String(flags.asset) : parsed.assetRef;
  const contractsDir = defaultContractsDir(env);
  const pubDir = flags.pub
    ? resolve(flags.pub)
    : env.M3_CUSTODIAN_PUB_DIR
      ? resolve(env.M3_CUSTODIAN_PUB_DIR)
      : custodianKeyDir(contractsDir, chainId);

  const verified = await verifyAttestation({
    attBytes,
    loadPublicKey: () => readCustodianKey(pubDir),
    chainId,
    inputAssetRef,
    addon: loadAddon(env.PQ_CORE_ADDON),
  });
  console.log(`VALID: ${verified.assetRef} seq ${verified.seq} reserve ${verified.reserve}`);
  console.log(`valuationTs:  ${verified.valuationTs}`);
  console.log(`envelopeHash: ${verified.envelopeHash}`);
  console.log(`verifier:     ${verified.verifier}`);
  console.log(`public key:   ${pubDir}`);
  return EXIT.OK;
}

async function cmdBook(argv, env) {
  const { flags, positionals } = parseFlags(argv, {
    value: ["dir", "rpc-url", "deployments"],
    bool: ["rebuild"],
  });
  if (positionals.length !== 1) {
    throw new CustodianError(
      "MissingArg",
      EXIT.INPUT,
      "usage: book <asset> [--dir <path>] [--rpc-url <url>] [--deployments <file>] [--rebuild]",
    );
  }
  const assetRef = positionals[0];
  assertValidAssetRef(assetRef);
  const dir = flags.dir ? resolve(flags.dir) : defaultCustodianDir(env);
  const bPath = bookPath(dir, assetRef);
  const rpcUrl = flags["rpc-url"] ?? env.M3_RPC_URL ?? "http://127.0.0.1:8545";
  const contractsDir = defaultContractsDir(env);
  const assetId = assetIdOf(assetRef);
  const chain = await readChainState(rpcUrl, flags.deployments, contractsDir, assetId);

  if (flags.rebuild) {
    const fromBlock = chain.dep.deployBlock !== undefined ? BigInt(chain.dep.deployBlock) : 0n;
    const logs = await withRpc(rpcUrl, () =>
      fetchAttestationLogs(
        chain.client,
        chain.dep.attestationSource,
        assetId,
        fromBlock,
        chain.latestBlock,
      ),
    );
    const rebuilt = rebuildBookFromEvents(
      bPath,
      assetRef,
      logs.map((l) => ({
        seq: l.args.seq,
        reserve: l.args.reserve,
        valuationTs: l.args.valuationTs,
        envelopeHash: l.args.envelopeHash,
      })),
    );
    console.log(`rebuilt ${rebuilt.length} entry/entries into ${bPath}`);
  }

  const book = readAndVerifyBook(bPath, assetRef);
  const rec = reconcileBookWithChain(book, chain);
  console.log(`book:   ${bPath} (${book.entries.length} line(s), highest seq B=${rec.B})`);
  console.log(
    `chain:  source seq=${chain.sourceSeq}, registry seq=${chain.registrySeq} (C=${rec.C})`,
  );
  console.log(`status: ${rec.status}${rec.canSign ? ` (next seq ${rec.nextSeq})` : ""}`);
  if (rec.reason) console.log(`detail: ${rec.reason}`);
  for (const e of book.entries) {
    console.log(
      `  seq ${e.seq}  ${e.status.padEnd(12)}  reserve=${e.reserve}  ts=${e.valuationTs}  hash=${e.envelopeHash}${e.reason ? `  reason=${JSON.stringify(e.reason)}` : ""}`,
    );
  }
  return rec.canSign ? EXIT.OK : EXIT.BOOK;
}

export async function main(argv, env = process.env) {
  console.log(SIMULATED_CUSTODIAN_BANNER);
  const [sub, ...rest] = argv;
  try {
    if (sub === "keygen") return await cmdKeygen(rest, env);
    if (sub === "sign") return await cmdSign(rest, env);
    if (sub === "void") return await cmdVoid(rest, env);
    if (sub === "ack") return await cmdAck(rest, env);
    if (sub === "verify") return await cmdVerify(rest, env);
    if (sub === "book") return await cmdBook(rest, env);
    console.error("usage: m3:custodian <keygen|sign|void|ack|verify|book> [options]");
    return EXIT.INPUT;
  } catch (e) {
    if (e instanceof CustodianError || e instanceof OnboardError) {
      console.error(e.message);
      return e.exitCode;
    }
    throw e;
  }
}

if (isMain(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
