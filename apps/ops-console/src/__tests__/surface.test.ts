/**
 * AC-14 (T6.1b point 7), widened by T6.4 for S3 and S4: the console can only register, submit
 * an attestation, admit, mint and freeze a lot, and add a claim and register an investor. No
 * transfer, forced transfer, burn, recovery, unfreeze or pause call exists in its source, and
 * the owner's setTokenFor is only ever encoded as calldata.
 *
 * S7, Deploy (T5.4), has its own list: it sends the thirteen transactions of the plan through
 * one place, signs one kind of message, and may name only the calls below.
 *
 * S5, the owners (T6.4), has its own list: the owner calls of T5.2 §2, carried out by the owner
 * wallet only. It signs with the one signing function of S7.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// vitest runs from apps/ops-console.
const SRC = join(process.cwd(), "src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__tests__" ? [] : files(p);
    return /\.(ts|tsx)$/.test(f) ? [p] : [];
  });

const isDeploy = (f: string) => /[\\/]deploy[\\/]|DeployPage\.tsx$/.test(f);
const isOwners = (f: string) => /[\\/]owners[\\/]|OwnersPage\.tsx$/.test(f);
const source = (keep: (f: string) => boolean) =>
  files(SRC)
    .filter(keep)
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");

function expectCalls(src: string, calls: Record<string, number>) {
  for (const [call, times] of Object.entries(calls)) {
    expect(src.match(new RegExp(`\\.${call}\\(`, "g"))?.length ?? 0, call).toBe(times);
  }
}

it("exposes only the calls of S2, S3 and S4", () => {
  const src = source((f) => !isDeploy(f) && !isOwners(f));
  const writes = [...src.matchAll(/write\([^,]+,\s*\w+,\s*"(\w+)"/g)].map((m) => m[1]);
  expect(new Set(writes)).toEqual(
    new Set([
      "register",
      "submitAttestation",
      "admit",
      "mint",
      "freeze",
      "addClaim",
      "registerIdentity",
    ]),
  );
  for (const forbidden of [
    "transfer",
    "transferFrom",
    "batchTransfer",
    "forcedTransfer",
    "burn",
    "recoveryAddress",
    "setAddressFrozen",
    "freezePartialTokens",
    "unfreeze",
    "pause",
    "unpause",
  ]) {
    expect(src).not.toMatch(new RegExp(`["'.]${forbidden}["'(]`));
  }
  // S4 also deploys one contract, the investor's identity, and signs one message, the claim.
  expectCalls(src, {
    deployContract: 1,
    signMessage: 1,
    writeContract: 1,
    sendTransaction: 0,
    signTypedData: 1, // the officer approves one wallet (DBG-19)
  });
  expect(src).not.toMatch(/writeContract\([^)]*setTokenFor/);
});

it("the Deploy screen sends from one place and names only the setup calls", () => {
  const src = source(isDeploy);
  expectCalls(src, {
    sendTransaction: 1,
    signTypedData: 1,
    deployContract: 0,
    signMessage: 0,
    writeContract: 0,
    sendRawTransaction: 0,
  });
  const encoded = [...src.matchAll(/encodeFunctionData\(\{[^}]*?functionName: "(\w+)"/g)].map(
    (m) => m[1],
  );
  expect(new Set(encoded)).toEqual(
    new Set([
      "setup",
      "createProxyWithNonce",
      "multiSend",
      "execTransaction",
      "addTrustedIssuer",
      "bindIdentityRegistry",
      "addAgent",
      "setValuationWindow",
      "addSubmitter",
      "setAttestationSource",
      "addModule",
      "unpause",
    ]),
  );
  // Every request that goes to the wallet without viem.
  const asked = [...src.matchAll(/method: "(\w+)"/g)].map((m) => m[1]);
  expect(new Set(asked)).toEqual(
    new Set([
      "eth_chainId",
      "eth_accounts",
      "wallet_requestPermissions",
      "eth_requestAccounts",
      "POST",
    ]),
  );
  // AC-T5.4-7: no key is typed or made here.
  expect(src).not.toMatch(/privateKey|mnemonic|type="password"/i);
});

it("the owners' screen names only the owner calls of T5.2 and sends only through the owner wallet", () => {
  const src = source(isOwners);
  expectCalls(src, {
    sendTransaction: 0,
    signTypedData: 0,
    signMessage: 0,
    deployContract: 0,
    writeContract: 0,
    sendRawTransaction: 0,
  });
  expect(src.match(/\bwrite\(/g)).toHaveLength(1);
  expect(src).toMatch(/write\(\s*d\.owner,\s*safeAbi,\s*"execTransaction"/);
  expect(src).not.toMatch(
    /forcedTransfer|recoveryAddress|"burn|"mint|setCompliance|setIdentityRegistry|swapOwner|changeThreshold|addTrustedIssuer|setName|privateKey/i,
  );
});
