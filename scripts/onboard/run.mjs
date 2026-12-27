#!/usr/bin/env node
/**
 * `pnpm m3:onboard <input.json> [--submit] [--broadcast]` (T6.1a spec §1, T5.2 spec).
 *
 * Stage 1 (here): validate the input with the T6.0 validator, verify the custodian's
 * ML-DSA-65 signature (clause 1, ADR 0027) and write `.onboard/<slug>.verified.json`.
 * Stage 2: `forge script script/OnboardAsset.s.sol`, with no --ffi. Without --broadcast
 * the whole run is a dry run. Keys come only from the environment.
 *
 * Two people run this (D3). The submitter runs it with --submit and M3_SUBMITTER_PK, which
 * records the attestation and nothing else. The agent runs it without --submit and with
 * M3_AGENT_PK, which registers, admits and mints. Both verify the signature themselves.
 *
 * Exit codes: 0 done, 1 bad input, 2 waiting for the owner multisig, 3 attestation
 * rejected, 4 stage 2 stopped (forge's named error is printed above it), 5 waiting for the
 * submitter, 6 the registry holds something other than the verified attestation, 7 the RPC
 * cannot be reached. forge itself exits 0 when a script reverts, so success is read from the
 * ONBOARD_STATUS line.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  WAITING_FOR_OWNER_SENTENCE,
  WAITING_FOR_SUBMITTER_SENTENCE,
  assetRegistryAbi,
  attestationMismatchSentence,
  validateOnboardingInput,
} from "@rwa-vault/types";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import {
  EXIT,
  OnboardError,
  REPO_ROOT,
  RpcTransportError,
  isMain,
  loadAddon,
  custodianKeyDir,
  readCustodianKey,
  redactUrl,
  rpc,
  verifyAttestation,
} from "./lib.mjs";

export async function main(argv, env = process.env) {
  const args = argv.filter((a) => !a.startsWith("--"));
  const flags = argv.filter((a) => a.startsWith("--"));
  const broadcast = flags.includes("--broadcast");
  const submit = flags.includes("--submit");
  if (args.length !== 1 || flags.some((f) => f !== "--broadcast" && f !== "--submit")) {
    console.error("usage: pnpm m3:onboard <input.json> [--submit] [--broadcast]");
    return EXIT.INPUT;
  }
  const contractsDir = resolve(env.ONBOARD_CONTRACTS_DIR ?? resolve(REPO_ROOT, "contracts"));
  const rpcUrl = env.M3_RPC_URL ?? "http://127.0.0.1:8545";
  let anySent = false; // whether this run is known to have sent a transaction

  try {
    // 2.1 validate
    const raw = readFileSync(resolve(env.INIT_CWD ?? process.cwd(), args[0]), "utf8");
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      throw new OnboardError(
        "InvalidJson",
        EXIT.INPUT,
        `${args[0]} is not valid JSON (${e.message})`,
      );
    }
    const result = validateOnboardingInput(parsed);
    if (!result.ok) {
      for (const i of result.issues) console.error(`${i.path || "/"}: ${i.message}`);
      return EXIT.INPUT;
    }
    const input = result.value;

    // 2.3 clause 1, against the chain the RPC serves
    const chainId = Number(await rpc(rpcUrl, "eth_chainId"));
    const att = input.attestations[0];
    const attBytes = att.path
      ? readFileSync(resolve(contractsDir, att.path))
      : Buffer.from(att.bytesBase64, "base64");
    const verified = await verifyAttestation({
      attBytes,
      loadPublicKey: () => readCustodianKey(custodianKeyDir(contractsDir, chainId), chainId),
      chainId,
      inputAssetRef: input.assetId,
      addon: loadAddon(env.PQ_CORE_ADDON),
    });
    console.log(`clause 1: custodian signature valid (${verified.verifier}), seq ${verified.seq}`);

    const outDir = resolve(contractsDir, ".onboard");
    mkdirSync(outDir, { recursive: true });
    const verifiedPath = resolve(outDir, `${input.assetId}.verified.json`);
    const inputPath = resolve(outDir, `${input.assetId}.input.json`);
    writeFileSync(verifiedPath, JSON.stringify(verified, null, 2) + "\n");
    writeFileSync(inputPath, raw); // forge reads exactly the bytes that were validated

    // Stage 2
    const forgeArgs = ["script", "script/OnboardAsset.s.sol", "--rpc-url", rpcUrl];
    if (submit) forgeArgs.push("--sig", "submit()");
    if (broadcast) forgeArgs.push("--broadcast");
    else console.log("DRY RUN: nothing is sent. Add --broadcast to send.");
    const startedAt = Date.now();
    const { code, stdout } = await runForge(env.ONBOARD_FORGE_BIN ?? "forge", forgeArgs, {
      cwd: contractsDir,
      env: { ...env, ONBOARD_INPUT: inputPath, ONBOARD_VERIFIED: verifiedPath },
    });
    const status = /ONBOARD_STATUS=(\w+)/.exec(stdout)?.[1];
    const entry = submit ? "submit" : "run";
    if (code !== 0 || !status) {
      if (broadcast) {
        const sent = sentTransactions(readBroadcastRun(contractsDir, chainId, startedAt, entry));
        if (sent.length > 0) {
          anySent = true;
          console.log("transactions:");
          for (const tx of sent) {
            console.log(
              `  ${tx.hash}  ${tx.label}${tx.confirmed ? "" : "  (sent, not confirmed)"}`,
            );
          }
          console.error(
            "Onboarding stopped; the named error above says why. Stopped part-way; re-run to continue.",
          );
          if (sent.some((tx) => !tx.confirmed)) {
            console.error(
              "Wait until the unconfirmed transactions are mined or dropped before you re-run.",
            );
          }
          if ((await readRegistryState(contractsDir, rpcUrl, verified)) === 2) {
            await checkRegistry(contractsDir, rpcUrl, verified);
          }
          return EXIT.SCRIPT_FAILED;
        }
      }
      console.error("Onboarding stopped; the named error above says why. Nothing was sent.");
      return EXIT.SCRIPT_FAILED;
    }
    if (broadcast) anySent = printTxHashes(contractsDir, chainId, startedAt, entry);
    if (status === "WAITING_FOR_OWNER") {
      console.log(WAITING_FOR_OWNER_SENTENCE);
      if (broadcast) {
        console.log(`The call to sign is in contracts/deployments/${chainId}.owner-calls.json.`);
      } else {
        console.log(
          "DRY RUN: owner-calls.json was not written. Broadcast registration with --broadcast first before asking the owners to sign.",
        );
      }
      return EXIT.WAITING_FOR_OWNER;
    }
    if (status === "WAITING_FOR_SUBMITTER") {
      console.log(WAITING_FOR_SUBMITTER_SENTENCE);
      return EXIT.WAITING_FOR_SUBMITTER;
    }
    if (broadcast && status === "MINTED") await checkRegistry(contractsDir, rpcUrl, verified);
    return 0;
  } catch (e) {
    if (e instanceof OnboardError) {
      console.error(e.message);
      return e.exitCode;
    }
    if (e instanceof RpcTransportError) {
      const why = e.status ? `answered HTTP ${e.status}` : "did not answer";
      console.error(
        `RpcUnreachable: the RPC at ${redactUrl(rpcUrl)} ${why}. ` +
          (anySent
            ? "The transactions listed above were sent, but the registry was not checked. Re-run when the RPC is back."
            : "Nothing was sent. Check that the node is running and that M3_RPC_URL is right."),
      );
      return EXIT.RPC_UNREACHABLE;
    }
    throw e;
  }
}

/**
 * After the transactions are mined, the registry must hold exactly the attestation verified
 * above. The script checks the same before sending, but a submitter could replace the record
 * between that check and the block (T5.2 spec, AC-T5.2-5).
 */
async function checkRegistry(contractsDir, rpcUrl, verified) {
  const { assetRegistry } = JSON.parse(
    readFileSync(resolve(contractsDir, "deployments", `${verified.chainId}.json`), "utf8"),
  );
  const read = async (functionName) => {
    const data = encodeFunctionData({
      abi: assetRegistryAbi,
      functionName,
      args: [verified.assetId],
    });
    const result = await rpc(rpcUrl, "eth_call", [{ to: assetRegistry, data }, "latest"]);
    return decodeFunctionResult({ abi: assetRegistryAbi, functionName, data: result });
  };
  for (const [functionName, field] of [
    ["lastSequenceOf", "seq"],
    ["reserveOf", "reserve"],
    ["valuationTsOf", "valuationTs"],
  ]) {
    if ((await read(functionName)) !== BigInt(verified[field])) {
      throw new OnboardError(
        `AttestationMismatch(${field})`,
        EXIT.REGISTRY_MISMATCH,
        attestationMismatchSentence(field),
      );
    }
  }
  console.log("registry check: the admitted record is the attestation the custodian signed");
}

function runForge(bin, args, opts) {
  // A .mjs stand-in (tests) runs through node: Windows cannot start a script by its shebang.
  if (bin.endsWith(".mjs")) [bin, args] = [process.execPath, [bin, ...args]];
  return new Promise((resolveRun, reject) => {
    const child = spawn(bin, args, { ...opts, stdio: ["ignore", "pipe", "inherit"] });
    let stdout = "";
    child.stdout.on("data", (b) => {
      stdout += b;
      process.stdout.write(b);
    });
    child.on("error", reject);
    child.on("close", (code) => resolveRun({ code: code ?? 1, stdout }));
  });
}

async function readRegistryState(contractsDir, rpcUrl, verified) {
  const { assetRegistry } = JSON.parse(
    readFileSync(resolve(contractsDir, "deployments", `${verified.chainId}.json`), "utf8"),
  );
  const data = encodeFunctionData({
    abi: assetRegistryAbi,
    functionName: "stateOf",
    args: [verified.assetId],
  });
  const result = await rpc(rpcUrl, "eth_call", [{ to: assetRegistry, data }, "latest"]);
  return Number(
    decodeFunctionResult({ abi: assetRegistryAbi, functionName: "stateOf", data: result }),
  );
}

function readBroadcastRun(contractsDir, chainId, startedAt, entry) {
  const p = resolve(
    contractsDir,
    "broadcast/OnboardAsset.s.sol",
    String(chainId),
    `${entry}-latest.json`,
  );
  return existsSync(p) && statSync(p).mtimeMs >= startedAt
    ? JSON.parse(readFileSync(p, "utf8"))
    : {};
}

/**
 * What this run sent. forge fills in `hash` when it sends a transaction and adds the receipt
 * only once it is mined, so a hash without a receipt is "sent, not confirmed", never "not sent".
 */
function sentTransactions(run) {
  const mined = new Set((run.receipts ?? []).map((r) => r.transactionHash?.toLowerCase()));
  return (run.transactions ?? [])
    .filter((tx) => tx.hash)
    .map((tx) => ({
      hash: tx.hash,
      label: tx.function ?? tx.transactionType ?? "CALL",
      confirmed: mined.has(tx.hash.toLowerCase()),
    }));
}

/** Prints this run's transaction hashes and says whether there were any; forge leaves the previous file in place when nothing is sent. */
function printTxHashes(contractsDir, chainId, startedAt, entry) {
  const run = readBroadcastRun(contractsDir, chainId, startedAt, entry);
  if (!run.transactions?.length) {
    console.log("transactions: none sent by this run");
    return false;
  }
  console.log("transactions:");
  for (const tx of run.transactions ?? [])
    console.log(`  ${tx.hash}  ${tx.function ?? tx.transactionType}`);
  return true;
}

if (isMain(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
