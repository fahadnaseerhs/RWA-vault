/**
 * Shared by the custodian test files: a mock JSON-RPC chain, temp folders and a script runner.
 * Importing it starts one mock chain per test file. A broadcast `submitAttestation` or `admit`
 * changes the mock's state the way the contracts would.
 */
import { after, before } from "node:test";
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { assetRegistryAbi, custodianAttestationSourceAbi } from "@rwa-vault/types";
import { decodeFunctionData, encodeFunctionResult, parseTransaction } from "viem";
import { REPO_ROOT, assetIdOf, loadAddon } from "../onboard/lib.mjs";
import { ZERO_HASH } from "./book.mjs";

export const CLI = resolve(REPO_ROOT, "scripts/custodian/cli.mjs");
export const ATTEST = resolve(REPO_ROOT, "scripts/custodian/attest.mjs");
export const NOW = 1_800_000_000;
export const ASSET = "gold-lot-002";
export const ASSET_ID = assetIdOf(ASSET);
export const FAKE_REGISTRY = "0xbCF26943C0197d2eE0E5D05c716Be60cc2761508";
export const FAKE_SOURCE = "0x59F2f1fCfE2474fD5F0b9BA1E73ca90b143Eb8d0";
// Well-known public anvil test keys (accounts 1 and 4). Never used off anvil.
export const AGENT_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
export const SUBMITTER_PK = "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a";

export const addon = loadAddon();

export let server;
export let rpcUrl;
export let chainState;
export let logRequests = [];

export function resetChain(over = {}) {
  logRequests = [];
  chainState = {
    chainId: 31337,
    timestamp: NOW,
    blockNumber: 1n,
    noCode: false,
    logs: [],
    state: 2, // LIVE
    registrySeq: 1,
    registryReserve: 999900000000000000000n,
    valuationWindow: 86400,
    isAgent: true,
    isSubmitter: true,
    sourceLatest: {
      assetId: ASSET_ID,
      reserve: 999900000000000000000n,
      seq: 1n,
      valuationTs: BigInt(NOW - 60),
    },
    sourceEnvelopeHash: ZERO_HASH,
    txCount: 0,
    ...over,
  };
}

export function handleEthCall(to, data) {
  const addr = to.toLowerCase();
  if (addr === FAKE_REGISTRY.toLowerCase()) {
    const { functionName } = decodeFunctionData({ abi: assetRegistryAbi, data });
    const map = {
      stateOf: chainState.state,
      lastSequenceOf: BigInt(chainState.registrySeq),
      reserveOf: chainState.registryReserve,
      valuationTsOf: BigInt(chainState.sourceLatest.valuationTs),
      valuationWindowOf: BigInt(chainState.valuationWindow),
      isAgent: chainState.isAgent,
    };
    return encodeFunctionResult({
      abi: assetRegistryAbi,
      functionName,
      result: map[functionName],
    });
  }
  if (addr === FAKE_SOURCE.toLowerCase()) {
    const { functionName } = decodeFunctionData({
      abi: custodianAttestationSourceAbi,
      data,
    });
    const map = {
      latest: chainState.sourceLatest,
      envelopeHashOf: chainState.sourceEnvelopeHash,
      isSubmitter: chainState.isSubmitter,
    };
    return encodeFunctionResult({
      abi: custodianAttestationSourceAbi,
      functionName,
      result: map[functionName],
    });
  }
  throw new Error(`unexpected eth_call to ${to}`);
}

before(async () => {
  resetChain();
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { id, method, params } = JSON.parse(body);
      let result = null;
      if (chainState.failAfterChainId && method !== "eth_chainId") {
        if (chainState.failAfterChainId === "drop") return req.socket.destroy();
        res.statusCode = 500;
        return res.end("<html>bad gateway</html>");
      }
      if (method === "eth_chainId") {
        result = "0x" + chainState.chainId.toString(16);
      } else if (method === "eth_getBlockByNumber") {
        result = {
          number: "0x" + chainState.blockNumber.toString(16),
          timestamp: "0x" + chainState.timestamp.toString(16),
          hash: "0x" + "11".repeat(32),
          parentHash: ZERO_HASH,
          gasLimit: "0x1c9c380",
          gasUsed: "0x0",
          baseFeePerGas: "0x0",
        };
      } else if (method === "eth_getCode") {
        result = chainState.noCode ? "0x" : "0x6000";
      } else if (method === "eth_call") {
        result = handleEthCall(params[0].to, params[0].data);
      } else if (method === "eth_getTransactionCount") {
        result = "0x" + chainState.txCount.toString(16);
      } else if (method === "eth_estimateGas") {
        result = "0x30000";
      } else if (method === "eth_gasPrice" || method === "eth_maxPriorityFeePerGas") {
        result = "0x1";
      } else if (method === "eth_sendRawTransaction") {
        chainState.txCount++;
        applyTransaction(parseTransaction(params[0]));
        result = "0x" + "ab".repeat(32);
      } else if (method === "eth_getTransactionReceipt") {
        result = {
          transactionHash: params[0],
          transactionIndex: "0x0",
          blockHash: "0x" + "11".repeat(32),
          blockNumber: "0x1",
          from: "0x0000000000000000000000000000000000000001",
          to: FAKE_SOURCE,
          cumulativeGasUsed: "0x10000",
          gasUsed: "0x10000",
          logs: [],
          logsBloom: "0x" + "00".repeat(256),
          status: "0x1",
          type: "0x2",
        };
      } else if (method === "eth_blockNumber") {
        result = "0x" + chainState.blockNumber.toString(16);
      } else if (method === "eth_getLogs") {
        logRequests.push(params[0]);
        result = chainState.logs;
      } else {
        res.setHeader("content-type", "application/json");
        const error = { code: -32601, message: `the mock has no ${method}` };
        return res.end(JSON.stringify({ jsonrpc: "2.0", id, error }));
      }
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  rpcUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

/** What the real contracts would store; the mock does not repeat their checks. */
function applyTransaction({ to, data }) {
  const isSource = to.toLowerCase() === FAKE_SOURCE.toLowerCase();
  const { functionName, args } = decodeFunctionData({
    abi: isSource ? custodianAttestationSourceAbi : assetRegistryAbi,
    data,
  });
  if (functionName === "submitAttestation") {
    chainState.sourceLatest = args[0];
    chainState.sourceEnvelopeHash = args[1];
  } else if (functionName === "admit") {
    chainState.registrySeq = Number(chainState.sourceLatest.seq);
    chainState.registryReserve = chainState.sourceLatest.reserve;
  }
}

export function runScript(scriptPath, args, env = {}, stdinText) {
  return new Promise((resolveRun) => {
    const child = execFile(
      process.execPath,
      [scriptPath, ...args],
      { env: { ...process.env, M3_RPC_URL: rpcUrl, ...env } },
      (err, stdout, stderr) =>
        resolveRun({
          code: err ? (err.code ?? 1) : 0,
          stdout,
          stderr,
        }),
    );
    if (stdinText !== undefined) {
      child.stdin.end(stdinText);
    }
  });
}

export function makeTempSetup() {
  const root = mkdtempSync(resolve(tmpdir(), "qora-custodian-test-"));
  const custDir = resolve(root, "custodian");
  const pubDir = resolve(root, "pub");
  const depPath = resolve(root, "31337.json");
  mkdirSync(pubDir, { recursive: true });
  writeFileSync(
    depPath,
    JSON.stringify({
      assetRegistry: FAKE_REGISTRY,
      attestationSource: FAKE_SOURCE,
    }),
  );
  return { root, custDir, pubDir, depPath };
}
