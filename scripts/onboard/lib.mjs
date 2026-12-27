/**
 * T6.1a stage 1: clause 1 off-chain (ADR 0027) for the interim MS1 fixture attestation.
 *
 * The custodian's ML-DSA-65 signature is checked here with the pq-core napi addon, and a
 * verified file is written for `contracts/script/OnboardAsset.s.sol`, which never runs a
 * subprocess. The real M2 envelope replaces the format below behind the same two seams:
 * the verified file and `IReserveAttestationSource` (T6.1a spec §2, §7).
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { keccak256, toHex } from "viem";
import {
  ATTESTATION_ALGORITHM,
  ATTESTATION_FORMAT,
  BAD_ATTESTATION_SIG_SENTENCE,
  MalformedAttestationError,
  assetIdOf,
  attestationMessage,
  custodianKeyProblem,
  metadataHash,
  parseFixtureAttestation,
} from "@rwa-vault/types";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const DEFAULT_ADDON = resolve(REPO_ROOT, "packages/pq-core/pq-core.node");

// The recipes and sentences are shared with the ops-console page (T6.1b points 2, 6).
export { assetIdOf, attestationMessage, metadataHash };
export const ANVIL_CHAIN_ID = 31337;

/**
 * True when the module at `moduleUrl` is the file node was started with. Compares URLs built by
 * node, because `file://${path}` is not a valid file URL for a Windows path.
 */
export function isMain(moduleUrl, entry = process.argv[1]) {
  return entry !== undefined && moduleUrl === pathToFileURL(entry).href;
}

/**
 * Exit codes: 1 bad input, 2 waiting for the owner multisig, 3 attestation rejected, 4 stage 2
 * stopped, 5 waiting for the submitter, 6 the registry does not hold the verified attestation.
 */
export const EXIT = {
  INPUT: 1,
  WAITING_FOR_OWNER: 2,
  ATTESTATION: 3,
  SCRIPT_FAILED: 4,
  WAITING_FOR_SUBMITTER: 5,
  REGISTRY_MISMATCH: 6,
  RPC_UNREACHABLE: 7,
};

export const BAD_SIGNATURE_SENTENCE = BAD_ATTESTATION_SIG_SENTENCE;

export class OnboardError extends Error {
  /** @param {string} code named error, e.g. "BadAttestationSig(...)" @param {number} exitCode */
  constructor(code, exitCode, message) {
    super(`${code}: ${message}`);
    this.code = code;
    this.exitCode = exitCode;
  }
}

/** The pq-core napi addon (`pnpm pq:addon` builds it). */
export function loadAddon(path = process.env.PQ_CORE_ADDON ?? DEFAULT_ADDON) {
  try {
    return createRequire(import.meta.url)(path);
  } catch (e) {
    throw new OnboardError(
      "PqCoreAddonMissing",
      EXIT.INPUT,
      `cannot load the pq-core addon at ${path}; run \`pnpm pq:addon\` first (${e.message})`,
    );
  }
}

/** Parses the envelope, turning a shape problem into exit 3. */
export function parseAttestation(bytes) {
  try {
    return parseFixtureAttestation(bytes);
  } catch (e) {
    if (e instanceof MalformedAttestationError) {
      throw new OnboardError("MalformedAttestation", EXIT.ATTESTATION, e.message);
    }
    throw e;
  }
}

/**
 * Where the custodian key is read from. The registered key is committed in
 * `contracts/script/input/`. On anvil only, a devnet fixture key written by
 * `make-fixture-attestation.mjs` to `contracts/.onboard/` (gitignored) takes precedence, so a
 * rehearsal never rewrites tracked files.
 */
export function custodianKeyDir(contractsDir, chainId) {
  const devnet = resolve(contractsDir, ".onboard");
  if (chainId === ANVIL_CHAIN_ID && existsSync(resolve(devnet, "custodian.json"))) return devnet;
  return resolve(contractsDir, "script/input");
}

/**
 * Reads the custodian key from `dir` and checks it against `custodianKeyHash`. Off the practice
 * chain the committed practice key is refused (AC-T5.3a-4).
 */
export function readCustodianKey(dir, chainId) {
  const pubPath = resolve(dir, "custodian.mldsa65.pub");
  const cfgPath = resolve(dir, "custodian.json");
  if (!existsSync(pubPath) || !existsSync(cfgPath)) {
    throw new OnboardError(
      "CustodianKeyMissing",
      EXIT.ATTESTATION,
      `no custodian key at ${dir} (custodian.mldsa65.pub and custodian.json)`,
    );
  }
  const pub = readFileSync(pubPath);
  const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
  const problem = chainId === undefined ? undefined : custodianKeyProblem(cfg.note, chainId);
  if (problem) throw new OnboardError("PracticeCustodianKey", EXIT.ATTESTATION, problem);
  const got = keccak256(pub);
  if (got.toLowerCase() !== String(cfg.custodianKeyHash).toLowerCase()) {
    throw new OnboardError(
      `CustodianKeyMismatch(${cfg.custodianKeyHash}, ${got})`,
      EXIT.ATTESTATION,
      "custodian.mldsa65.pub does not hash to custodianKeyHash in custodian.json",
    );
  }
  return pub;
}

/**
 * Clause 1 and the envelope cross-checks (spec §2.3). The key is loaded only after the
 * chain and asset checks, through `loadPublicKey`.
 * @returns the verified record written to `.onboard/<slug>.verified.json`
 */
export async function verifyAttestation({
  attBytes,
  loadPublicKey,
  chainId,
  inputAssetRef,
  addon,
  now,
}) {
  const a = parseAttestation(attBytes);
  if (a.chainId !== chainId) {
    throw new OnboardError(
      `AttestationForOtherChain(${chainId}, ${a.chainId})`,
      EXIT.ATTESTATION,
      `this attestation was signed for chain ${a.chainId}, but the RPC is chain ${chainId}`,
    );
  }
  if (a.assetRef !== inputAssetRef) {
    throw new OnboardError(
      `AttestationForOtherAsset(${inputAssetRef}, ${a.assetRef})`,
      EXIT.ATTESTATION,
      `the input is for "${inputAssetRef}" but the attestation is for "${a.assetRef}"`,
    );
  }
  const publicKey = loadPublicKey();
  let ok = false;
  try {
    ok = await addon.verify(
      "ml-dsa-65",
      Buffer.from(publicKey),
      Buffer.from(attestationMessage(a)),
      Buffer.from(a.signature, "base64"),
    );
  } catch {
    ok = false; // a malformed signature is just an invalid one
  }
  if (!ok) throw new OnboardError("BadAttestationSig", EXIT.ATTESTATION, BAD_SIGNATURE_SENTENCE);

  const pkg = JSON.parse(readFileSync(resolve(REPO_ROOT, "packages/pq-core/package.json"), "utf8"));
  return {
    chainId: a.chainId,
    assetRef: a.assetRef,
    assetId: assetIdOf(a.assetRef),
    reserve: a.reserve,
    seq: a.seq,
    valuationTs: a.valuationTs,
    envelopeHash: keccak256(toHex(attBytes)),
    verifiedAt: new Date((now ?? Date.now() / 1000) * 1000).toISOString(),
    verifier: `pq-core ml-dsa-65 ${pkg.version}`,
  };
}

/** Builds and signs a fixture envelope (devnet only; the caller checks the chain). */
export async function signFixtureAttestation({
  addon,
  privateKey,
  chainId,
  assetRef,
  reserve,
  seq,
  valuationTs,
}) {
  const body = {
    format: ATTESTATION_FORMAT,
    algorithm: ATTESTATION_ALGORITHM,
    chainId,
    assetRef,
    reserve: String(reserve),
    seq,
    valuationTs,
  };
  const sig = await addon.sign(
    "ml-dsa-65",
    Buffer.from(privateKey),
    Buffer.from(attestationMessage(body)),
  );
  return { ...body, signature: Buffer.from(sig).toString("base64") };
}

/** The RPC did not answer, or answered with something that is not JSON. Never holds the URL. */
export class RpcTransportError extends Error {
  /** @param {string} message @param {number} [status] HTTP status, when there was an answer */
  constructor(message, status) {
    super(message);
    this.name = "RpcTransportError";
    this.status = status;
  }
}

/** Scheme and host of `url`; anything after them is replaced by "/…". */
export function redactUrl(url) {
  try {
    const u = new URL(url);
    const hidden = u.pathname !== "/" || u.search || u.hash || u.username || u.password;
    return `${u.protocol}//${u.host}${hidden ? "/…" : ""}`;
  } catch {
    return "(not a valid URL)";
  }
}

/** The connection was closed under the request, before any answer. */
const CONNECTION_CLOSED = new Set(["ECONNRESET", "EPIPE", "UND_ERR_SOCKET"]);

/**
 * Minimal JSON-RPC call, so stage 1 needs no node beyond the one it targets. For reads only: when
 * the connection is closed before an answer it asks once more, because a server drops an idle
 * connection and `fetch` may not have noticed yet (it cannot while the slip-book lock is awaited).
 */
export async function rpc(url, method, params = []) {
  const ask = () =>
    fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  let res;
  try {
    res = await ask().catch(async (e) => {
      if (!CONNECTION_CLOSED.has(e.cause?.code)) throw e;
      await sleep(50); // lets the other dead connections be noticed too
      return ask();
    });
  } catch {
    throw new RpcTransportError(`${method}: the RPC did not answer`);
  }
  let body;
  try {
    body = await res.json();
  } catch {
    throw new RpcTransportError(`${method}: the RPC did not answer with JSON`, res.status);
  }
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result;
}
