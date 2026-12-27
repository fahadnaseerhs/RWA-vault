/** T5.4: the plan, the owner calls and the owner wallet's signatures, without a chain. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { ownerCalls, type OwnerCallAddresses } from "../deploy/owner-calls.js";
import {
  CONTRACT_STEPS,
  DEFAULT_NAMES,
  ROLE_KEYS,
  TX_STEPS,
  formProblems,
  isAllowedChain,
  makePlan,
  type PlanForm,
} from "../deploy/plan.js";
import { batchData, batchTypedData, joinSignatures, normalise, signedBy } from "../deploy/safe.js";

const repo = join(process.cwd(), "../..");
const read = (p: string) => readFileSync(join(repo, p), "utf8");
const address = (n: number) => getAddress(`0x${n.toString(16).padStart(40, "0")}`);

export const FORM: PlanForm = {
  ...(Object.fromEntries(ROLE_KEYS.map((k, i) => [k, address(i + 1)])) as Record<
    (typeof ROLE_KEYS)[number],
    string
  >),
  ...DEFAULT_NAMES,
};

describe("the form (AC-T5.4-6)", () => {
  it("accepts seven different addresses", () => {
    expect(formProblems(FORM)).toEqual([]);
    expect(makePlan(FORM, 31337, 5n).owners).toEqual([FORM.owner1, FORM.owner2, FORM.owner3]);
  });

  it("refuses every pair of roles with the same address, in any letter case", () => {
    for (const a of ROLE_KEYS) {
      for (const b of ROLE_KEYS) {
        if (a === b) continue;
        const same = { ...FORM, [a]: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" };
        same[b] = same[a]!.toLowerCase();
        expect(formProblems(same).join(), `${a} = ${b}`).toMatch(/are the same address/);
      }
    }
  });

  it("refuses what is not an address, and the zero address", () => {
    expect(formProblems({ ...FORM, kyc: "0x12" })).toEqual([
      "KYC officer: this is not an address.",
    ]);
    expect(formProblems({ ...FORM, agent: address(0) })).toHaveLength(1);
  });

  it("starts with Fahad's token name, and asks for no special name", () => {
    expect(DEFAULT_NAMES).toEqual({
      lot: "gold-lot-002",
      tokenName: "Zaiver",
      tokenSymbol: "ZAIVER",
    });
    expect(formProblems({ ...FORM, lot: "sim-trial-1" })).toEqual([]);
    expect(formProblems({ ...FORM, tokenName: " " })).toEqual(["Token name is empty."]);
  });
});

it("knows only the practice copy and Arbitrum Sepolia (AC-T5.4-2)", () => {
  expect([31337, 421614].every(isAllowedChain)).toBe(true);
  for (const other of [1, 42161, 11155111, 8453, 0]) expect(isAllowedChain(other)).toBe(false);
});

it("sends thirteen transactions, the contracts in the script's order", () => {
  expect(TX_STEPS).toHaveLength(13);
  const script = read("contracts/script/DeployM3.s.sol");
  const body = script.slice(
    script.indexOf("function _deploy("),
    script.indexOf("// 2: the project"),
  );
  const order = [...body.matchAll(/d\.(\w+) =/g)].map((m) => m[1]);
  expect(order).toEqual([...CONTRACT_STEPS]);
});

it("AC-T5.4-5: the owner calls and the batch equal the shared vector", () => {
  const v = JSON.parse(read("packages/types/fixtures/owner-calls.json")) as {
    agent: Address;
    submitter: Address;
    valuationWindow: number;
    addresses: OwnerCallAddresses;
    calls: string;
    batchData: Hex;
  };
  const calls = ownerCalls(v, v.addresses);
  expect(calls).toHaveLength(10);
  // The script writes checksummed addresses and lower-case data.
  expect(JSON.stringify(calls.map((c) => ({ to: c.to, value: "0", data: c.data })))).toBe(v.calls);
  expect(batchData(calls)).toBe(v.batchData);
});

describe("owner signatures (AC-T5.4-4)", () => {
  // Public anvil test keys.
  const a = privateKeyToAccount(
    "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  );
  const b = privateKeyToAccount(
    "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  );
  const typed = batchTypedData(31337, address(9), "0x1234", 0n);

  it("names the owner who signed, and nobody for a stranger or another network", async () => {
    const signature = await a.signTypedData(typed);
    expect(await signedBy(typed, signature, [b.address, a.address])).toBe(a.address);
    expect(await signedBy(typed, signature, [b.address])).toBeUndefined();
    const elsewhere = batchTypedData(421614, address(9), "0x1234", 0n);
    expect(await signedBy(elsewhere, signature, [a.address])).toBeUndefined();
    expect(await signedBy(typed, "0x1234", [a.address])).toBeUndefined();
  });

  it("joins them by address, whatever the order they came in", () => {
    const one = { owner: a.address, signature: "0xaa" as Hex }; // 0xf39F…
    const two = { owner: b.address, signature: "0xbb" as Hex }; // 0x7099…
    expect(joinSignatures([one, two])).toBe("0xbbaa");
    expect(joinSignatures([two, one])).toBe("0xbbaa");
  });

  it("writes v as 27 or 28 when a wallet answers 0 or 1", async () => {
    const signature = await a.signTypedData(typed);
    const v = Number.parseInt(signature.slice(-2), 16);
    const short = `${signature.slice(0, -2)}0${v - 27}` as Hex;
    expect(normalise(short)).toBe(signature);
    expect(normalise(signature)).toBe(signature);
  });
});

it("checks everything the script's verifyWiring checks, by name, and two things more", () => {
  const names = (text: string, re: RegExp) => [...text.matchAll(re)].map((m) => m[1]);
  const script = names(read("contracts/script/DeployM3.s.sol"), /_check\([\s\S]*?, "([\w.]+)"\);/g);
  const ours = names(
    readFileSync(join(process.cwd(), "src/deploy/wiring.ts"), "utf8"),
    /\[\s*"([a-z]+\.\w+)",/g,
  );
  expect(script.length).toBeGreaterThan(25);
  expect(new Set(ours)).toEqual(new Set([...script, "safe.owners", "kyc.key"]));
});
