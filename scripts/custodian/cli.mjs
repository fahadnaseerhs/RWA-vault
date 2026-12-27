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
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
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
  verifyAttestation,
} from "../onboard/lib.mjs";
import {
  CustodianError,
  EXIT,
  SIMULATED_CUSTODIAN_BANNER,
  bookPath,
  computeFineReserve,
  readAndVerifyBook,
  rebuildBookFromEvents,
  reconcileBookWithChain,
} from "./book.mjs";
import {
  acknowledgeSlip,
  assertOutsideRepo,
  assertValidAssetRef,
  createKey,
  fetchAttestationLogs,
  isLotKnown,
  keyFiles,
  readChainState,
  reserveNumber,
  signReserved,
  voidSlip,
} from "./engine.mjs";
import { withRpc } from "./rpc-errors.mjs";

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
  const { pubPath, cfgPath, hash } = await createKey(dir, loadAddon(env.PQ_CORE_ADDON));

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
  const { keyPath } = keyFiles(dir);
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
      const taken = await reserveNumber({
        bPath,
        assetRef,
        reserve,
        shown,
        startedAt: first.B,
        readChain: () => readChainState(rpcUrl, flags.deployments, contractsDir, assetId),
        refuseExisting: refuseExistingEnvelope,
        acceptNew: !prompt, // otherwise the person is asked again
        onChange(now, nowChain) {
          console.log(
            `Slip ${shown.seq} is no longer the next one; the next number is ${now.nextSeq}.`,
          );
          printSummary(now, nowChain);
        },
      });
      ({ reserved, shown } = taken);
    }
  } finally {
    prompt?.close();
  }

  const { seq: nextSeq, valuationTs } = shown;
  const outPath = envelopePath(nextSeq);
  const { envelopeHash } = await signReserved({
    addon,
    privateKey,
    bPath,
    assetRef,
    reserve,
    shown,
    outPath,
  });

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
  await voidSlip({
    bPath,
    assetRef,
    seq,
    reason: flags.reason,
    readChain: () =>
      readChainState(
        flags["rpc-url"] ?? env.M3_RPC_URL ?? "http://127.0.0.1:8545",
        flags.deployments,
        defaultContractsDir(env),
        assetIdOf(assetRef),
      ),
  });
  console.log(`voided seq ${seq} for ${assetRef} in ${bPath} (the number will not be reused)`);
  return EXIT.OK;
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
  await acknowledgeSlip({
    bPath,
    assetRef,
    seq,
    reason: flags.reason,
    onState: (state) => console.log(state.reason),
    readChain: () =>
      readChainState(
        flags["rpc-url"] ?? env.M3_RPC_URL ?? "http://127.0.0.1:8545",
        flags.deployments,
        defaultContractsDir(env),
        assetIdOf(assetRef),
      ),
  });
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
