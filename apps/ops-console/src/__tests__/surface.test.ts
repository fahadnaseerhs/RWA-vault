/**
 * AC-14 (T6.1b point 7), widened by T6.4 for S3 and S4: the console can only register, submit
 * an attestation, admit, mint and freeze a lot, and add a claim and register an investor. No
 * transfer, forced transfer, burn, recovery, unfreeze or pause call exists in its source, and
 * the owner's setTokenFor is only ever encoded as calldata.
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

it("exposes only the calls of S2, S3 and S4", () => {
  const src = files(SRC)
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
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
  for (const [call, times] of [
    ["deployContract", 1],
    ["signMessage", 1],
    ["writeContract", 1],
    ["sendTransaction", 0],
    ["signTypedData", 0],
  ] as const) {
    expect(src.match(new RegExp(`\\.${call}\\(`, "g"))?.length ?? 0, call).toBe(times);
  }
  expect(src).not.toMatch(/writeContract\([^)]*setTokenFor/);
});
