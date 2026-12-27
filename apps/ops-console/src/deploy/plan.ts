/**
 * The Deploy screen's plan (T5.4 §2): who holds which key, and the thirteen transactions in
 * order. Every transaction is worked out from the plan and the addresses that already exist,
 * so a reopened page builds exactly the same one again.
 */
import {
  assetLiveModuleAbi,
  assetLiveModuleBytecode,
  assetRegistryAbi,
  assetRegistryBytecode,
  claimIssuerAbi,
  claimIssuerBytecode,
  claimTopicsRegistryAbi,
  claimTopicsRegistryBytecode,
  custodianAttestationSourceAbi,
  custodianAttestationSourceBytecode,
  identityRegistryAbi,
  identityRegistryBytecode,
  identityRegistryStorageAbi,
  identityRegistryStorageBytecode,
  modularComplianceAbi,
  modularComplianceBytecode,
  tokenAbi,
  tokenBytecode,
  trustedIssuersRegistryAbi,
  trustedIssuersRegistryBytecode,
} from "@rwa-vault/types";
import {
  encodeDeployData,
  encodeFunctionData,
  isAddress,
  zeroAddress,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import { ownerCalls } from "./owner-calls.js";
import { PROXY_FACTORY, batchData, createSafeData, execData } from "./safe.js";

export const PRACTICE = 31337;
export const PUBLIC_TEST = 421614;
/** T5.4 rule 1. Everything else is refused, Arbitrum's main network above all. */
export const isAllowedChain = (chainId: number) => chainId === PRACTICE || chainId === PUBLIC_TEST;

export interface Plan {
  readonly chainId: number;
  readonly agent: Address;
  readonly submitter: Address;
  readonly kyc: Address;
  readonly owners: readonly [Address, Address, Address];
  /** Only checked against the others: one wallet, one role. It is not written anywhere. */
  readonly investor: Address;
  readonly lot: string;
  readonly tokenName: string;
  readonly tokenSymbol: string;
  readonly valuationWindow: number;
  /** Makes the owner wallet's address new each time. A decimal number. */
  readonly salt: string;
}

/** `DeployM3._deploy` order. */
export const CONTRACT_STEPS = [
  "claimTopicsRegistry",
  "trustedIssuersRegistry",
  "identityRegistryStorage",
  "identityRegistry",
  "assetRegistry",
  "attestationSource",
  "compliance",
  "assetLiveModule",
  "token",
] as const;
export type ContractStep = (typeof CONTRACT_STEPS)[number];

export const TX_STEPS = ["safe", ...CONTRACT_STEPS, "kycIssuer", "ownerBatch", "unpause"] as const;
export type TxStep = (typeof TX_STEPS)[number];
export type CreateStep = "safe" | ContractStep | "kycIssuer";
export type Addresses = Readonly<Record<CreateStep, Address>>;

export const isCreate = (s: TxStep): s is CreateStep => s !== "ownerBatch" && s !== "unpause";

export interface Tx {
  /** Absent for a new contract. */
  readonly to?: Address;
  readonly data: Hex;
}

/** The transaction of one step. `signatures` are the owners', joined, for `ownerBatch` only. */
export function stepTx(
  step: TxStep,
  p: Plan,
  have: Partial<Addresses>,
  signatures: Hex = "0x",
): Tx {
  const need = (s: CreateStep): Address => {
    const a = have[s];
    if (!a) throw new Error(`${step} comes after ${s}`);
    return a;
  };
  const create = (abi: Abi, bytecode: Hex, args: unknown[]): Tx => ({
    data: encodeDeployData({ abi, bytecode, args }),
  });
  switch (step) {
    case "safe":
      return { to: PROXY_FACTORY, data: createSafeData(p.owners, BigInt(p.salt)) };
    case "claimTopicsRegistry":
      return create(claimTopicsRegistryAbi, claimTopicsRegistryBytecode, [need("safe")]);
    case "trustedIssuersRegistry":
      return create(trustedIssuersRegistryAbi, trustedIssuersRegistryBytecode, [need("safe")]);
    case "identityRegistryStorage":
      return create(identityRegistryStorageAbi, identityRegistryStorageBytecode, [need("safe")]);
    case "identityRegistry":
      return create(identityRegistryAbi, identityRegistryBytecode, [
        need("safe"),
        need("trustedIssuersRegistry"),
        need("claimTopicsRegistry"),
        need("identityRegistryStorage"),
      ]);
    case "assetRegistry":
      return create(assetRegistryAbi, assetRegistryBytecode, [need("safe")]);
    case "attestationSource":
      return create(custodianAttestationSourceAbi, custodianAttestationSourceBytecode, [
        need("safe"),
      ]);
    case "compliance":
      return create(modularComplianceAbi, modularComplianceBytecode, [need("safe")]);
    case "assetLiveModule":
      return create(assetLiveModuleAbi, assetLiveModuleBytecode, [need("assetRegistry")]);
    case "token":
      return create(tokenAbi, tokenBytecode, [
        need("safe"),
        need("identityRegistry"),
        need("compliance"),
        p.tokenName,
        p.tokenSymbol,
        zeroAddress,
      ]);
    case "kycIssuer":
      return create(claimIssuerAbi, claimIssuerBytecode, [p.kyc]);
    case "ownerBatch":
      return {
        to: need("safe"),
        data: execData(batchData(ownerCalls(p, all(have))), signatures),
      };
    case "unpause":
      return {
        to: need("token"),
        data: encodeFunctionData({ abi: tokenAbi, functionName: "unpause" }),
      };
  }
}

/** Every address, or an error naming the first one missing. */
export function all(have: Partial<Addresses>): Addresses {
  for (const s of TX_STEPS) {
    if (isCreate(s) && !have[s]) throw new Error(`${s} does not exist yet`);
  }
  return have as Addresses;
}

export const ROLE_NAMES = {
  agent: "Agent",
  submitter: "Submitter",
  kyc: "KYC officer",
  owner1: "Owner 1",
  owner2: "Owner 2",
  owner3: "Owner 3",
  investor: "Investor",
} as const;
export type RoleKey = keyof typeof ROLE_NAMES;
export const ROLE_KEYS = Object.keys(ROLE_NAMES) as RoleKey[];

export function roles(p: Plan): Record<RoleKey, Address> {
  const [owner1, owner2, owner3] = p.owners;
  return {
    agent: p.agent,
    submitter: p.submitter,
    kyc: p.kyc,
    owner1,
    owner2,
    owner3,
    investor: p.investor,
  };
}

export const roleOf = (p: Plan, account: Address): string | undefined => {
  const key = ROLE_KEYS.find((k) => roles(p)[k].toLowerCase() === account.toLowerCase());
  return key && ROLE_NAMES[key];
};

export type PlanForm = Record<RoleKey | "lot" | "tokenName" | "tokenSymbol", string>;

/** What a fresh form holds, on both networks (T5 thread, ruling of 2026-12-27 14:45). */
export const DEFAULT_NAMES = {
  lot: "gold-lot-002",
  tokenName: "Zaiver",
  tokenSymbol: "ZAIVER",
} as const;

/** What is wrong with the form, in words. Empty means a plan can be made (AC-T5.4-6). */
export function formProblems(f: PlanForm): string[] {
  const out: string[] = [];
  const seen = new Map<string, string>();
  for (const k of ROLE_KEYS) {
    const a = f[k].trim();
    if (!isAddress(a) || a === zeroAddress) {
      out.push(`${ROLE_NAMES[k]}: this is not an address.`);
      continue;
    }
    const other = seen.get(a.toLowerCase());
    if (other) out.push(`${other} and ${ROLE_NAMES[k]} are the same address. Each needs its own.`);
    else seen.set(a.toLowerCase(), ROLE_NAMES[k]);
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.lot.trim())) {
    out.push("Lot name: small letters, numbers and single dashes only.");
  }
  if (!f.tokenName.trim()) out.push("Token name is empty.");
  if (!f.tokenSymbol.trim()) out.push("Token symbol is empty.");
  return out;
}

export function makePlan(f: PlanForm, chainId: number, salt: bigint): Plan {
  const at = (k: RoleKey) => f[k].trim() as Address;
  return {
    chainId,
    agent: at("agent"),
    submitter: at("submitter"),
    kyc: at("kyc"),
    owners: [at("owner1"), at("owner2"), at("owner3")],
    investor: at("investor"),
    lot: f.lot.trim(),
    tokenName: f.tokenName.trim(),
    tokenSymbol: f.tokenSymbol.trim(),
    valuationWindow: 86400, // ADR 0018
    salt: salt.toString(),
  };
}
