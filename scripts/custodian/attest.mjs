#!/usr/bin/env node
/**
 * T8.2 submission & re-attestation CLI (`Specs/T8 - Custodian Attestation Portal Spec.md` §3, §5).
 *
 * Commands:
 *   m3:attest submit <file> [--rpc-url <url>] [--pub <dir>] [--deployments <file>] [--broadcast]
 *   m3:attest admit  <file> [--rpc-url <url>] [--pub <dir>] [--deployments <file>] [--broadcast]
 *
 * Both preview by default (Q33): they run every check, print what would be sent and send
 * nothing. Only `--broadcast` sends. `--dry-run` spells out the default.
 *
 * Strict role separation (D3, T5.2, T8.4):
 * - `submit` reads ONLY `M3_SUBMITTER_PK` and posts to `CustodianAttestationSource`.
 * - `admit`  reads ONLY `M3_AGENT_PK`, requires the asset to be LIVE (refuses PENDING/UNREGISTERED/
 *   FROZEN — use `m3:onboard` for initial admission), verifies every on-chain field against the
 *   signed envelope, and calls `AssetRegistry.admit(assetId, 0)`.
 * - Neither command ever opens a custodian private key.
 * - Reuses `verifyAttestation` from `scripts/onboard/lib.mjs` (no second verifier).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  WAITING_FOR_SUBMITTER_SENTENCE,
  assetRegistryAbi,
  attestationMismatchSentence,
  custodianAttestationSourceAbi,
  sourceHoldsNewerSentence,
  staleSequenceSentence,
  valuationInFutureSentence,
  valuationStaleSentence,
} from "@rwa-vault/types";
import { createPublicClient, createWalletClient, decodeEventLog, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  OnboardError,
  REPO_ROOT,
  custodianKeyDir,
  isMain,
  loadAddon,
  parseAttestation,
  readCustodianKey,
  rpc,
  verifyAttestation,
} from "../onboard/lib.mjs";
import { CustodianError, EXIT, SIMULATED_CUSTODIAN_BANNER } from "./book.mjs";
import { waitForReceipt, withRpc } from "./rpc-errors.mjs";

const STATE_NAMES = ["UNREGISTERED", "PENDING", "LIVE", "FROZEN"];
const LIVE_STATE = 2;

function normalizePk(raw, envName) {
  if (!raw || typeof raw !== "string") {
    throw new CustodianError("MissingKey", EXIT.KEY, `${envName} is required for this command`);
  }
  const trimmed = raw.trim();
  const hex = trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) {
    throw new CustodianError(
      "InvalidKey",
      EXIT.KEY,
      `${envName} must be a 32-byte hex private key`,
    );
  }
  return hex;
}

const ALLOWED_VALUE_FLAGS = new Set(["rpc-url", "pub", "deployments"]);
const ALLOWED_BOOL_FLAGS = new Set(["dry-run", "broadcast"]);

function parseFlags(argv) {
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
      if (ALLOWED_BOOL_FLAGS.has(k)) {
        throw new CustodianError(
          "InvalidFlagValue",
          EXIT.INPUT,
          `flag --${k} does not take a value`,
        );
      }
      if (!ALLOWED_VALUE_FLAGS.has(k)) {
        throw new CustodianError("UnknownFlag", EXIT.INPUT, `unknown flag --${k}`);
      }
      if (v.length === 0) {
        throw new CustodianError("MissingFlagValue", EXIT.INPUT, `flag --${k} requires a value`);
      }
      flags[k] = v;
      continue;
    }
    const k = arg.slice(2);
    if (ALLOWED_BOOL_FLAGS.has(k)) {
      flags[k] = true;
    } else if (ALLOWED_VALUE_FLAGS.has(k)) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith("--")) {
        throw new CustodianError("MissingFlagValue", EXIT.INPUT, `flag --${k} requires a value`);
      }
      flags[k] = argv[++i];
    } else {
      throw new CustodianError("UnknownFlag", EXIT.INPUT, `unknown flag --${k}`);
    }
  }
  if (flags["dry-run"] && flags.broadcast) {
    throw new CustodianError(
      "ConflictingFlags",
      EXIT.INPUT,
      "--dry-run and --broadcast contradict each other; nothing was sent",
    );
  }
  return { flags, positionals };
}

/** The default (Q33): shows the transaction that `--broadcast` would send. */
function printPreview(command, from, to, call, fields) {
  console.log("--- WOULD SEND ---");
  console.log(`from:         ${from}`);
  console.log(`to:           ${to}`);
  console.log(`call:         ${call}`);
  for (const [k, v] of Object.entries(fields)) console.log(`${`${k}:`.padEnd(14)}${v}`);
  console.log(
    `DRY RUN: checks passed; nothing was sent. Send it with: pnpm m3:attest ${command} <file> --broadcast`,
  );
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

function makeChain(chainId) {
  return {
    id: chainId,
    name: `chain-${chainId}`,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [] } },
  };
}

async function verifyEnvelopeFile(filePath, flags, env, rpcUrl) {
  const resolved = resolve(env.INIT_CWD ?? process.cwd(), filePath);
  if (!existsSync(resolved)) {
    throw new CustodianError(
      "EnvelopeMissing",
      EXIT.INPUT,
      `attestation file not found: ${resolved}`,
    );
  }
  const attBytes = readFileSync(resolved);
  const parsed = parseAttestation(attBytes);
  const chainId = Number(await rpc(rpcUrl, "eth_chainId"));
  const contractsDir = resolve(env.ONBOARD_CONTRACTS_DIR ?? resolve(REPO_ROOT, "contracts"));
  const pubDir = flags.pub
    ? resolve(flags.pub)
    : env.M3_CUSTODIAN_PUB_DIR
      ? resolve(env.M3_CUSTODIAN_PUB_DIR)
      : custodianKeyDir(contractsDir, chainId);

  const verified = await verifyAttestation({
    attBytes,
    loadPublicKey: () => readCustodianKey(pubDir, chainId),
    chainId,
    inputAssetRef: parsed.assetRef,
    addon: loadAddon(env.PQ_CORE_ADDON),
  });
  return { verified, chainId, contractsDir, pubDir };
}

function checkSourceFieldsMatch(latest, envHash, verified) {
  if (latest.assetId.toLowerCase() !== verified.assetId.toLowerCase()) {
    throw new CustodianError(
      "AttestationMismatch(assetId)",
      EXIT.ATTESTATION,
      attestationMismatchSentence("assetId"),
    );
  }
  if (BigInt(latest.reserve) !== BigInt(verified.reserve)) {
    throw new CustodianError(
      "AttestationMismatch(reserve)",
      EXIT.ATTESTATION,
      attestationMismatchSentence("reserve"),
    );
  }
  if (BigInt(latest.valuationTs) !== BigInt(verified.valuationTs)) {
    throw new CustodianError(
      "AttestationMismatch(valuationTs)",
      EXIT.ATTESTATION,
      attestationMismatchSentence("valuationTs"),
    );
  }
  if (envHash.toLowerCase() !== verified.envelopeHash.toLowerCase()) {
    throw new CustodianError(
      "AttestationMismatch(envelopeHash)",
      EXIT.ATTESTATION,
      attestationMismatchSentence("envelopeHash"),
    );
  }
}

async function cmdSubmit(argv, env) {
  const { flags, positionals } = parseFlags(argv);
  if (positionals.length !== 1) {
    throw new CustodianError(
      "MissingArg",
      EXIT.INPUT,
      "usage: m3:attest submit <file> [--rpc-url <url>] [--pub <dir>] [--deployments <file>] [--broadcast]",
    );
  }
  const rpcUrl = flags["rpc-url"] ?? env.M3_RPC_URL ?? "http://127.0.0.1:8545";
  const pk = normalizePk(env.M3_SUBMITTER_PK, "M3_SUBMITTER_PK");
  const account = privateKeyToAccount(pk);
  return withRpc(rpcUrl, () => submitEnvelope(positionals[0], flags, env, rpcUrl, account));
}

async function submitEnvelope(file, flags, env, rpcUrl, account) {
  const { verified, chainId, contractsDir } = await verifyEnvelopeFile(file, flags, env, rpcUrl);
  console.log(`clause 1: custodian signature valid (${verified.verifier}), seq ${verified.seq}`);

  const dep = readDeployment(flags.deployments, contractsDir, chainId);
  const client = createPublicClient({ transport: http(rpcUrl) });
  await assertContractDeployed(
    client,
    dep.attestationSource,
    "CustodianAttestationSource",
    chainId,
  );
  const [isSub, latest, envHash, block] = await Promise.all([
    client.readContract({
      address: dep.attestationSource,
      abi: custodianAttestationSourceAbi,
      functionName: "isSubmitter",
      args: [account.address],
    }),
    client.readContract({
      address: dep.attestationSource,
      abi: custodianAttestationSourceAbi,
      functionName: "latest",
      args: [verified.assetId],
    }),
    client.readContract({
      address: dep.attestationSource,
      abi: custodianAttestationSourceAbi,
      functionName: "envelopeHashOf",
      args: [verified.assetId],
    }),
    client.getBlock({ blockTag: "latest" }),
  ]);

  if (!isSub) {
    throw new CustodianError(
      "NotAuthorisedSubmitter",
      EXIT.CHAIN,
      `account ${account.address} is not an authorised submitter on ${dep.attestationSource}`,
    );
  }

  const latestSeq = Number(latest.seq);
  if (latestSeq === verified.seq) {
    checkSourceFieldsMatch(latest, envHash, verified);
    console.log("The source already holds this exact attestation; nothing to send.");
    console.log("--- SUBMIT RECEIPT ---");
    console.log(`asset:        ${verified.assetRef}`);
    console.log(`seq:          ${verified.seq}`);
    console.log(`reserve:      ${verified.reserve}`);
    console.log(`valuationTs:  ${verified.valuationTs}`);
    console.log(`envelopeHash: ${verified.envelopeHash}`);
    return EXIT.OK;
  }
  if (latestSeq > verified.seq) {
    throw new CustodianError(
      "StaleSequence",
      EXIT.ATTESTATION,
      `${staleSequenceSentence(verified.seq, latestSeq)} ${sourceHoldsNewerSentence(latestSeq)}`,
    );
  }

  const chainNow = Number(block.timestamp);
  if (verified.valuationTs > chainNow) {
    throw new CustodianError(
      "ValuationInFuture",
      EXIT.ATTESTATION,
      valuationInFutureSentence(verified.valuationTs, chainNow),
    );
  }

  if (!flags.broadcast) {
    printPreview(
      "submit",
      account.address,
      `CustodianAttestationSource ${dep.attestationSource}`,
      "submitAttestation",
      {
        asset: verified.assetRef,
        assetId: verified.assetId,
        seq: verified.seq,
        reserve: verified.reserve,
        valuationTs: verified.valuationTs,
        envelopeHash: verified.envelopeHash,
      },
    );
    return EXIT.OK;
  }

  const wallet = createWalletClient({
    account,
    chain: makeChain(chainId),
    transport: http(rpcUrl),
  });
  const txHash = await wallet.writeContract({
    address: dep.attestationSource,
    abi: custodianAttestationSourceAbi,
    functionName: "submitAttestation",
    args: [
      {
        assetId: verified.assetId,
        reserve: BigInt(verified.reserve),
        seq: BigInt(verified.seq),
        valuationTs: BigInt(verified.valuationTs),
      },
      verified.envelopeHash,
    ],
  });
  console.log(`sent:         ${txHash}`); // before waiting: a lost connection must not hide it
  const receipt = await waitForReceipt(client, txHash);
  if (receipt.status === "reverted") {
    throw new CustodianError(
      "TransactionReverted",
      EXIT.CHAIN,
      `transaction ${txHash} reverted on chain`,
    );
  }

  // Read back and confirm every field on chain matches the verified envelope.
  const [afterLatest, afterHash] = await Promise.all([
    client.readContract({
      address: dep.attestationSource,
      abi: custodianAttestationSourceAbi,
      functionName: "latest",
      args: [verified.assetId],
    }),
    client.readContract({
      address: dep.attestationSource,
      abi: custodianAttestationSourceAbi,
      functionName: "envelopeHashOf",
      args: [verified.assetId],
    }),
  ]);
  if (Number(afterLatest.seq) !== verified.seq) {
    throw new CustodianError(
      "AttestationMismatch(seq)",
      EXIT.CHAIN,
      attestationMismatchSentence("seq"),
    );
  }
  checkSourceFieldsMatch(afterLatest, afterHash, verified);

  console.log("--- SUBMIT RECEIPT ---");
  console.log(`txHash:       ${txHash}`);
  console.log(`asset:        ${verified.assetRef}`);
  console.log(`seq:          ${verified.seq}`);
  console.log(`reserve:      ${verified.reserve}`);
  console.log(`valuationTs:  ${verified.valuationTs}`);
  console.log(`envelopeHash: ${verified.envelopeHash}`);
  return EXIT.OK;
}

async function cmdAdmit(argv, env) {
  const { flags, positionals } = parseFlags(argv);
  if (positionals.length !== 1) {
    throw new CustodianError(
      "MissingArg",
      EXIT.INPUT,
      "usage: m3:attest admit <file> [--rpc-url <url>] [--pub <dir>] [--deployments <file>] [--broadcast]",
    );
  }
  const rpcUrl = flags["rpc-url"] ?? env.M3_RPC_URL ?? "http://127.0.0.1:8545";
  const pk = normalizePk(env.M3_AGENT_PK, "M3_AGENT_PK");
  const account = privateKeyToAccount(pk);
  return withRpc(rpcUrl, () => admitEnvelope(positionals[0], flags, env, rpcUrl, account));
}

async function admitEnvelope(file, flags, env, rpcUrl, account) {
  const { verified, chainId, contractsDir } = await verifyEnvelopeFile(file, flags, env, rpcUrl);
  console.log(`clause 1: custodian signature valid (${verified.verifier}), seq ${verified.seq}`);

  const dep = readDeployment(flags.deployments, contractsDir, chainId);
  const client = createPublicClient({ transport: http(rpcUrl) });
  await Promise.all([
    assertContractDeployed(client, dep.assetRegistry, "AssetRegistry", chainId),
    assertContractDeployed(client, dep.attestationSource, "CustodianAttestationSource", chainId),
  ]);
  const [state, isAgent, lastSeq, window, latest, envHash, block] = await Promise.all([
    client.readContract({
      address: dep.assetRegistry,
      abi: assetRegistryAbi,
      functionName: "stateOf",
      args: [verified.assetId],
    }),
    client.readContract({
      address: dep.assetRegistry,
      abi: assetRegistryAbi,
      functionName: "isAgent",
      args: [account.address],
    }),
    client.readContract({
      address: dep.assetRegistry,
      abi: assetRegistryAbi,
      functionName: "lastSequenceOf",
      args: [verified.assetId],
    }),
    client.readContract({
      address: dep.assetRegistry,
      abi: assetRegistryAbi,
      functionName: "valuationWindowOf",
      args: [verified.assetId],
    }),
    client.readContract({
      address: dep.attestationSource,
      abi: custodianAttestationSourceAbi,
      functionName: "latest",
      args: [verified.assetId],
    }),
    client.readContract({
      address: dep.attestationSource,
      abi: custodianAttestationSourceAbi,
      functionName: "envelopeHashOf",
      args: [verified.assetId],
    }),
    client.getBlock({ blockTag: "latest" }),
  ]);

  const stateNum = Number(state);
  if (stateNum !== LIVE_STATE) {
    throw new CustodianError(
      "AssetNotLiveForReattestation",
      EXIT.CHAIN,
      `asset "${verified.assetRef}" is ${STATE_NAMES[stateNum] ?? stateNum}, not LIVE. ` +
        `\`m3:attest admit\` is for re-attestation of LIVE assets only; use \`m3:onboard\` for initial admission.`,
    );
  }
  if (!isAgent) {
    throw new CustodianError(
      "NotAuthorisedAgent",
      EXIT.CHAIN,
      `account ${account.address} is not an authorised agent on ${dep.assetRegistry}`,
    );
  }

  const latestSeq = Number(latest.seq);
  if (latestSeq < verified.seq) {
    throw new CustodianError("WaitingForSubmitter", EXIT.CHAIN, WAITING_FOR_SUBMITTER_SENTENCE);
  }
  if (latestSeq > verified.seq) {
    throw new CustodianError(
      "StaleSequence",
      EXIT.ATTESTATION,
      `${staleSequenceSentence(verified.seq, latestSeq)} ${sourceHoldsNewerSentence(latestSeq)}`,
    );
  }
  checkSourceFieldsMatch(latest, envHash, verified);

  const lastSeqNum = Number(lastSeq);
  if (verified.seq <= lastSeqNum) {
    throw new CustodianError(
      "StaleSequence",
      EXIT.ATTESTATION,
      staleSequenceSentence(verified.seq, lastSeqNum),
    );
  }

  const chainNow = Number(block.timestamp);
  if (verified.valuationTs > chainNow) {
    throw new CustodianError(
      "ValuationInFuture",
      EXIT.ATTESTATION,
      valuationInFutureSentence(verified.valuationTs, chainNow),
    );
  }
  const windowNum = Number(window);
  if (windowNum === 0 || chainNow - verified.valuationTs > windowNum) {
    throw new CustodianError(
      "ValuationStale",
      EXIT.ATTESTATION,
      valuationStaleSentence(verified.valuationTs, windowNum, chainNow),
    );
  }

  if (!flags.broadcast) {
    printPreview("admit", account.address, `AssetRegistry ${dep.assetRegistry}`, "admit", {
      asset: verified.assetRef,
      assetId: verified.assetId,
      seq: `${verified.seq} (registry now holds ${lastSeqNum})`,
      reserve: verified.reserve,
      valuationTs: verified.valuationTs,
    });
    return EXIT.OK;
  }

  const wallet = createWalletClient({
    account,
    chain: makeChain(chainId),
    transport: http(rpcUrl),
  });
  const txHash = await wallet.writeContract({
    address: dep.assetRegistry,
    abi: assetRegistryAbi,
    functionName: "admit",
    args: [verified.assetId, 0n],
  });
  console.log(`sent:         ${txHash}`); // before waiting: a lost connection must not hide it
  const receipt = await waitForReceipt(client, txHash);
  if (receipt.status === "reverted") {
    throw new CustodianError(
      "TransactionReverted",
      EXIT.CHAIN,
      `transaction ${txHash} reverted on chain`,
    );
  }

  const [afterSeq, afterReserve, afterTs] = await Promise.all([
    client.readContract({
      address: dep.assetRegistry,
      abi: assetRegistryAbi,
      functionName: "lastSequenceOf",
      args: [verified.assetId],
    }),
    client.readContract({
      address: dep.assetRegistry,
      abi: assetRegistryAbi,
      functionName: "reserveOf",
      args: [verified.assetId],
    }),
    client.readContract({
      address: dep.assetRegistry,
      abi: assetRegistryAbi,
      functionName: "valuationTsOf",
      args: [verified.assetId],
    }),
  ]);
  if (Number(afterSeq) !== verified.seq) {
    throw new CustodianError(
      "AttestationMismatch(admitted seq)",
      EXIT.CHAIN,
      attestationMismatchSentence("admitted seq"),
    );
  }
  if (BigInt(afterReserve) !== BigInt(verified.reserve)) {
    throw new CustodianError(
      "AttestationMismatch(admitted reserve)",
      EXIT.CHAIN,
      attestationMismatchSentence("admitted reserve"),
    );
  }
  if (Number(afterTs) !== verified.valuationTs) {
    throw new CustodianError(
      "AttestationMismatch(admitted valuationTs)",
      EXIT.CHAIN,
      attestationMismatchSentence("admitted valuationTs"),
    );
  }

  let underReserve = false;
  for (const log of receipt.logs ?? []) {
    try {
      const decoded = decodeEventLog({
        abi: assetRegistryAbi,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName === "UnderReserve") underReserve = true;
    } catch {
      // ignore logs from other contracts
    }
  }

  console.log("--- RE-ATTEST RECEIPT ---");
  console.log(`txHash:       ${txHash}`);
  console.log(`asset:        ${verified.assetRef}`);
  console.log(`state:        LIVE`);
  console.log(`seq:          ${verified.seq}`);
  console.log(`reserve:      ${verified.reserve}`);
  console.log(`valuationTs:  ${verified.valuationTs}`);
  console.log(`envelopeHash: ${verified.envelopeHash}`);
  if (underReserve) {
    console.log(
      "status:       UNDER RESERVE — new minting is blocked until reserve >= supply; transfers continue (ADR 0019 §3)",
    );
  }
  return EXIT.OK;
}

export async function main(argv, env = process.env) {
  console.log(SIMULATED_CUSTODIAN_BANNER);
  const [sub, ...rest] = argv;
  try {
    if (sub === "submit") return await cmdSubmit(rest, env);
    if (sub === "admit") return await cmdAdmit(rest, env);
    console.error("usage: m3:attest <submit|admit> <file> [--broadcast] [options]");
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
