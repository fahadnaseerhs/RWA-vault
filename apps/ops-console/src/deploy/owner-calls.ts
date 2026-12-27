/**
 * The ten owner calls, in the order of `DeployM3._deploy` (T5.4 rule 7). One list: the screen
 * shows `text` and signs `to` and `data`. `packages/types/fixtures/owner-calls.json` holds one
 * vector that this list and `DeployM3.ownerCallsJson()` are both tested against.
 */
import {
  assetRegistryAbi,
  custodianAttestationSourceAbi,
  identityRegistryAbi,
  identityRegistryStorageAbi,
  modularComplianceAbi,
  tokenAbi,
  trustedIssuersRegistryAbi,
} from "@rwa-vault/types";
import { encodeFunctionData, type Address, type Hex } from "viem";

const KYC_TOPIC = 1n;

export interface OwnerCall {
  readonly text: string;
  readonly to: Address;
  readonly data: Hex;
}

export interface OwnerCallInput {
  readonly agent: Address;
  readonly submitter: Address;
  readonly valuationWindow: number;
}

export type OwnerCallAddresses = Readonly<
  Record<
    | "kycIssuer"
    | "trustedIssuersRegistry"
    | "identityRegistryStorage"
    | "identityRegistry"
    | "assetRegistry"
    | "attestationSource"
    | "compliance"
    | "assetLiveModule"
    | "token",
    Address
  >
>;

export function ownerCalls(p: OwnerCallInput, a: OwnerCallAddresses): OwnerCall[] {
  const hours = p.valuationWindow / 3600;
  return [
    {
      text: "Trust the KYC issuer to approve investors",
      to: a.trustedIssuersRegistry,
      data: encodeFunctionData({
        abi: trustedIssuersRegistryAbi,
        functionName: "addTrustedIssuer",
        args: [a.kycIssuer, [KYC_TOPIC]],
      }),
    },
    {
      text: "Let the investor list write to its storage",
      to: a.identityRegistryStorage,
      data: encodeFunctionData({
        abi: identityRegistryStorageAbi,
        functionName: "bindIdentityRegistry",
        args: [a.identityRegistry],
      }),
    },
    {
      text: "Let the Agent register investors",
      to: a.identityRegistry,
      data: encodeFunctionData({
        abi: identityRegistryAbi,
        functionName: "addAgent",
        args: [p.agent],
      }),
    },
    {
      text: "Let the Agent register, admit and freeze lots",
      to: a.assetRegistry,
      data: encodeFunctionData({
        abi: assetRegistryAbi,
        functionName: "addAgent",
        args: [p.agent],
      }),
    },
    {
      text: `Accept a custodian slip for ${hours} hours`,
      to: a.assetRegistry,
      data: encodeFunctionData({
        abi: assetRegistryAbi,
        functionName: "setValuationWindow",
        args: [BigInt(p.valuationWindow)],
      }),
    },
    {
      text: "Let the Submitter post custodian slips",
      to: a.attestationSource,
      data: encodeFunctionData({
        abi: custodianAttestationSourceAbi,
        functionName: "addSubmitter",
        args: [p.submitter],
      }),
    },
    {
      text: "Read reserves from the custodian slips",
      to: a.assetRegistry,
      data: encodeFunctionData({
        abi: assetRegistryAbi,
        functionName: "setAttestationSource",
        args: [a.attestationSource],
      }),
    },
    {
      text: "Allow new tokens only while the lot is LIVE",
      to: a.compliance,
      data: encodeFunctionData({
        abi: modularComplianceAbi,
        functionName: "addModule",
        args: [a.assetLiveModule],
      }),
    },
    {
      text: "Let the Agent create tokens",
      to: a.token,
      data: encodeFunctionData({ abi: tokenAbi, functionName: "addAgent", args: [p.agent] }),
    },
    {
      text: "Let the token update the investor list when a wallet is recovered",
      to: a.identityRegistry,
      data: encodeFunctionData({
        abi: identityRegistryAbi,
        functionName: "addAgent",
        args: [a.token],
      }),
    },
  ];
}
