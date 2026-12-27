/**
 * Every check of `DeployM3.verifyWiring`, by the same names (a test compares the two lists),
 * then two of our own: who owns the owner wallet, and whose key the KYC issuer has.
 */
import {
  assetLiveModuleAbi,
  assetRegistryAbi,
  claimIssuerAbi,
  claimTopicsRegistryAbi,
  custodianAttestationSourceAbi,
  identityRegistryAbi,
  identityRegistryStorageAbi,
  modularComplianceAbi,
  tokenAbi,
  trustedIssuersRegistryAbi,
} from "@rwa-vault/types";
import { encodeAbiParameters, keccak256, zeroHash, type Address, type PublicClient } from "viem";
import type { Addresses, Plan } from "./plan.js";
import { THRESHOLD, safeAbi } from "./safe.js";

export interface WiringCheck {
  readonly id: string;
  readonly text: string;
  readonly ok: boolean;
}

const KYC_TOPIC = 1n;
const CLAIM_KEY = 3n;

export async function verifyWiring(
  pub: PublicClient,
  p: Plan,
  a: Addresses,
): Promise<WiringCheck[]> {
  const token = { address: a.token, abi: tokenAbi } as const;
  const list = { address: a.identityRegistry, abi: identityRegistryAbi } as const;
  const lots = { address: a.assetRegistry, abi: assetRegistryAbi } as const;
  const source = { address: a.attestationSource, abi: custodianAttestationSourceAbi } as const;
  const compliance = { address: a.compliance, abi: modularComplianceAbi } as const;
  const topics = { address: a.claimTopicsRegistry, abi: claimTopicsRegistryAbi } as const;
  const issuers = { address: a.trustedIssuersRegistry, abi: trustedIssuersRegistryAbi } as const;
  const storage = { address: a.identityRegistryStorage, abi: identityRegistryStorageAbi } as const;
  const safe = { address: a.safe, abi: safeAbi } as const;
  const read = pub.readContract;

  const is = async (got: Promise<Address>, want: Address) =>
    (await got).toLowerCase() === want.toLowerCase();
  const not = async (got: Promise<boolean>) => !(await got);

  const checks: [string, string, Promise<boolean>][] = [
    [
      "token.identityRegistry",
      "The token asks our investor list",
      is(read({ ...token, functionName: "identityRegistry" }), a.identityRegistry),
    ],
    [
      "token.compliance",
      "The token asks our rules contract",
      is(read({ ...token, functionName: "compliance" }), a.compliance),
    ],
    [
      "compliance.token",
      "The rules contract serves this token",
      is(read({ ...compliance, functionName: "getTokenBound" }), a.token),
    ],
    [
      "compliance.module",
      "The LIVE rule is switched on",
      read({ ...compliance, functionName: "isModuleBound", args: [a.assetLiveModule] }),
    ],
    [
      "module.registry",
      "The LIVE rule reads our lot registry",
      is(
        read({ address: a.assetLiveModule, abi: assetLiveModuleAbi, functionName: "registry" }),
        a.assetRegistry,
      ),
    ],
    [
      "ir.storage",
      "The investor list uses its own storage",
      is(read({ ...list, functionName: "identityStorage" }), a.identityRegistryStorage),
    ],
    [
      "ir.issuers",
      "The investor list asks our trusted issuers",
      is(read({ ...list, functionName: "issuersRegistry" }), a.trustedIssuersRegistry),
    ],
    [
      "ir.topics",
      "The investor list asks our claim topics",
      is(read({ ...list, functionName: "topicsRegistry" }), a.claimTopicsRegistry),
    ],
    [
      "topics.kycOnly",
      "KYC is the only approval an investor needs",
      read({ ...topics, functionName: "getClaimTopics" }).then(
        (t) => t.length === 1 && t[0] === KYC_TOPIC,
      ),
    ],
    [
      "issuers.kyc",
      "The KYC issuer is trusted",
      read({ ...issuers, functionName: "hasClaimTopic", args: [a.kycIssuer, KYC_TOPIC] }),
    ],
    [
      "registry.source",
      "Reserves come from the custodian slips",
      is(read({ ...lots, functionName: "attestationSource" }), a.attestationSource),
    ],
    [
      "registry.window",
      `A slip is accepted for ${p.valuationWindow / 3600} hours`,
      read({ ...lots, functionName: "valuationWindowOf", args: [zeroHash] }).then(
        (w) => BigInt(w) === BigInt(p.valuationWindow),
      ),
    ],
    [
      "registry.agent",
      "The Agent manages lots",
      read({ ...lots, functionName: "isAgent", args: [p.agent] }),
    ],
    [
      "token.agent",
      "The Agent creates tokens",
      read({ ...token, functionName: "isAgent", args: [p.agent] }),
    ],
    [
      "ir.agent",
      "The Agent registers investors",
      read({ ...list, functionName: "isAgent", args: [p.agent] }),
    ],
    [
      "ir.tokenAgent",
      "The token can update the investor list",
      read({ ...list, functionName: "isAgent", args: [a.token] }),
    ],
    [
      "source.submitter",
      "The Submitter posts slips",
      read({ ...source, functionName: "isSubmitter", args: [p.submitter] }),
    ],
    [
      "source.agentIsSubmitter",
      "The Agent cannot post slips",
      not(read({ ...source, functionName: "isSubmitter", args: [p.agent] })),
    ],
    [
      "registry.submitterIsAgent",
      "The Submitter cannot manage lots",
      not(read({ ...lots, functionName: "isAgent", args: [p.submitter] })),
    ],
    [
      "token.submitterIsAgent",
      "The Submitter cannot create tokens",
      not(read({ ...token, functionName: "isAgent", args: [p.submitter] })),
    ],
    [
      "ir.submitterIsAgent",
      "The Submitter cannot register investors",
      not(read({ ...list, functionName: "isAgent", args: [p.submitter] })),
    ],
    [
      "owner.topics",
      "The owner wallet owns the claim topics",
      is(read({ ...topics, functionName: "owner" }), a.safe),
    ],
    [
      "owner.issuers",
      "The owner wallet owns the trusted issuers",
      is(read({ ...issuers, functionName: "owner" }), a.safe),
    ],
    [
      "owner.storage",
      "The owner wallet owns the investor storage",
      is(read({ ...storage, functionName: "owner" }), a.safe),
    ],
    [
      "owner.ir",
      "The owner wallet owns the investor list",
      is(read({ ...list, functionName: "owner" }), a.safe),
    ],
    [
      "owner.registry",
      "The owner wallet owns the lot registry",
      is(read({ ...lots, functionName: "owner" }), a.safe),
    ],
    [
      "owner.source",
      "The owner wallet owns the slip record",
      is(read({ ...source, functionName: "owner" }), a.safe),
    ],
    [
      "owner.compliance",
      "The owner wallet owns the rules contract",
      is(read({ ...compliance, functionName: "owner" }), a.safe),
    ],
    [
      "owner.token",
      "The owner wallet owns the token",
      is(read({ ...token, functionName: "owner" }), a.safe),
    ],
    ["token.paused", "The token is open", not(read({ ...token, functionName: "paused" }))],
    [
      "safe.owners",
      "The owner wallet needs two of the three Owners",
      Promise.all([
        read({ ...safe, functionName: "getThreshold" }),
        read({ ...safe, functionName: "getOwners" }),
      ]).then(
        ([needed, who]) =>
          needed === BigInt(THRESHOLD) &&
          who.length === p.owners.length &&
          p.owners.every((o) => who.some((w) => w.toLowerCase() === o.toLowerCase())),
      ),
    ],
    [
      "kyc.key",
      "The KYC officer's key signs for the KYC issuer",
      read({
        address: a.kycIssuer,
        abi: claimIssuerAbi,
        functionName: "keyHasPurpose",
        args: [keccak256(encodeAbiParameters([{ type: "address" }], [p.kyc])), CLAIM_KEY],
      }),
    ],
  ];
  return Promise.all(checks.map(async ([id, text, ok]) => ({ id, text, ok: await ok })));
}
