/**
 * What a custodian can do, without a terminal or a screen: make the key, take a number, sign,
 * cancel and acknowledge. `cli.mjs` (typed commands) and `desk.mjs` (screen S1) both use it, so a
 * refusal of one is a refusal of the other (T8 spec §4).
 */
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import {
  MAX_ASSET_ID_LENGTH,
  PATTERNS,
  assetRegistryAbi,
  custodianAttestationSourceAbi,
} from "@rwa-vault/types";
import { createPublicClient, http, keccak256, parseAbiItem, toHex } from "viem";
import { REPO_ROOT, rpc, signFixtureAttestation } from "../onboard/lib.mjs";
import {
  CustodianError,
  EXIT,
  ZERO_HASH,
  appendBookEntry,
  readAndVerifyBook,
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

export function assertValidAssetRef(assetRef) {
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

export function readDeployment(deploymentsFlag, contractsDir, chainId) {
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

export function readChainState(rpcUrl, deploymentsFlag, contractsDir, assetId) {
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

export function isLotKnown(dir, assetRef, chainState, book, lotFile) {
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

/** The three files of a custodian folder that belong to the key. */
export function keyFiles(dir) {
  return {
    keyPath: resolve(dir, "custodian.mldsa65.key"),
    pubPath: resolve(dir, "custodian.mldsa65.pub"),
    cfgPath: resolve(dir, "custodian.json"),
  };
}

/** Makes the signing key in `dir`; never over an existing one, never inside the repo. */
export async function createKey(dir, addon) {
  assertOutsideRepo(dir);
  const { keyPath, pubPath, cfgPath } = keyFiles(dir);
  if (existsSync(keyPath) || existsSync(pubPath)) {
    throw new CustodianError(
      "KeyAlreadyExists",
      EXIT.KEY,
      `custodian key already exists in ${dir}; refusing to overwrite`,
    );
  }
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
  writeFileSync(keyPath, kp.privateKey, { mode: 0o600, flag: "wx" });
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
  return { pubPath, cfgPath, hash };
}

/**
 * Takes the number in `shown` for one slip. The lock covers one look at the book and the chain
 * and one line, never a question to the person. When `shown` is no longer the next number it
 * calls `onChange` and takes nothing, unless `acceptNew` says to go on with the new one.
 *
 * @param {{ bPath: string, assetRef: string, reserve: bigint, startedAt: number,
 *   shown: { seq: number, chainId: number, valuationTs: number }, readChain: () => Promise<any>,
 *   refuseExisting: (seq: number) => void, onChange?: (rec: any, chain: any) => void,
 *   acceptNew?: boolean }} p
 */
export async function reserveNumber(p) {
  const { bPath, assetRef } = p;
  let { shown } = p;
  const lock = acquireBookLock(bPath);
  try {
    const book = readAndVerifyBook(bPath, assetRef);
    const chain = await p.readChain();
    const now = reconcileBookWithChain(book, chain, { startedAt: p.startedAt });
    if (!now.canSign) throw new CustodianError(now.status, EXIT.BOOK, now.reason);
    p.refuseExisting(now.nextSeq);
    if (now.nextSeq !== shown.seq || chain.chainId !== shown.chainId) {
      p.onChange?.(now, chain);
      shown = { seq: now.nextSeq, chainId: chain.chainId, valuationTs: chain.chainNow };
      if (!p.acceptNew) return { reserved: false, shown };
    }
    appendBookEntry(
      bPath,
      {
        seq: shown.seq,
        reserve: p.reserve.toString(),
        valuationTs: shown.valuationTs,
        envelopeHash: ZERO_HASH,
        status: "reserved",
      },
      assetRef,
      lock,
    );
    return { reserved: true, shown };
  } finally {
    lock.release();
  }
}

/** Signs the number `reserveNumber` took: first the book line, then the slip file. */
export async function signReserved({
  addon,
  privateKey,
  bPath,
  assetRef,
  reserve,
  shown,
  outPath,
  reason,
}) {
  const { seq, chainId, valuationTs } = shown;
  let att;
  try {
    att = await signFixtureAttestation({
      addon,
      privateKey,
      chainId,
      assetRef,
      reserve: reserve.toString(),
      seq,
      valuationTs,
    });
  } catch (e) {
    throw new CustodianError(
      "SigningFailed",
      EXIT.KEY,
      `seq ${seq} was reserved but could not be signed; void it before signing again: ${e.message}`,
    );
  }
  const bytes = Buffer.from(JSON.stringify(att, null, 2) + "\n", "utf8");
  const envelopeHash = keccak256(toHex(bytes));
  appendBookEntry(
    bPath,
    {
      seq,
      reserve: reserve.toString(),
      valuationTs,
      envelopeHash,
      status: "signed",
      ...(reason ? { reason } : {}),
    },
    assetRef,
  );
  try {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, bytes, { flag: "wx" });
  } catch (e) {
    throw new CustodianError(
      "EnvelopeWriteFailed",
      EXIT.INPUT,
      `failed to write envelope ${outPath} (seq ${seq} was recorded in the slip book; void it before signing again): ${e.message}`,
    );
  }
  return { envelopeHash, bytes };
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

/** Cancels a slip that is not on chain; its number is never used again. */
export async function voidSlip({ bPath, assetRef, seq, reason, readChain }) {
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
    const chain = await readChain();
    if (Math.max(chain.sourceSeq, chain.registrySeq) >= seq) {
      throw new CustodianError(
        "CannotVoidSlip",
        EXIT.BOOK,
        `chain is already at or past seq ${seq} (source=${chain.sourceSeq}, registry=${chain.registrySeq})`,
      );
    }
    appendStatus(bPath, rec, "void", reason, lock);
  } finally {
    lock.release();
  }
}

/** Q35, AC-T8-12: records that a person has looked at a cancelled slip that is on chain. */
export async function acknowledgeSlip({ bPath, assetRef, seq, reason, readChain, onState }) {
  const lock = acquireBookLock(bPath);
  try {
    const book = readAndVerifyBook(bPath, assetRef);
    const rec = requireSlip(book, seq, bPath);
    const state = reconcileBookWithChain(book, await readChain());
    if (state.status !== "VOID_SLIP_ON_CHAIN" || state.voidSeq !== seq) {
      throw new CustodianError(
        "NothingToAcknowledge",
        EXIT.BOOK,
        `seq ${seq} is not a void slip that the chain holds as its latest (book status "${rec.latestStatus}", check: ${state.status}); nothing was written`,
      );
    }
    onState?.(state);
    appendStatus(bPath, rec, "acknowledged", reason, lock);
  } finally {
    lock.release();
  }
}
