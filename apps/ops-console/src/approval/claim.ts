/**
 * What the KYC officer signs (T5.3a §1). `packages/types/fixtures/kyc-claim.json` holds one
 * vector that both this code and the forge test of ClaimIssuer are held to.
 */
import { encodeAbiParameters, keccak256, type Address, type Hex } from "viem";

/** `ClaimTopics.KYC_TOPIC`. */
export const KYC_TOPIC = 1n;
/** ONCHAINID's scheme number for an ECDSA signature. */
export const ECDSA_SCHEME = 1n;

/** On chain for ever, so it says nothing about the person: no name, number or detail. */
export const CLAIM_DATA: Hex = encodeAbiParameters(
  [{ type: "string" }, { type: "uint256" }],
  ["SIMULATED kyc", KYC_TOPIC],
);

/** The 32 bytes the officer's wallet signs with `personal_sign`. */
export function claimHash(identity: Address): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }, { type: "bytes" }],
      [identity, KYC_TOPIC, CLAIM_DATA],
    ),
  );
}

/** How ONCHAINID names a key: the hash of its address, padded to 32 bytes. */
export function keyOf(wallet: Address): Hex {
  return keccak256(encodeAbiParameters([{ type: "address" }], [wallet]));
}
