/**
 * The KYC officer's approval of one wallet (DBG-19, T5.3a AC-7 to 9). The claim on the identity
 * names no wallet, so an approved investor could add a second one. This second signature is
 * typed data, is never sent to the chain, and names all five: the chain, the identity registry
 * (so an approval for a test copy is worth nothing on the real one), wallet, identity, country.
 */
import { recoverTypedDataAddress, type Address } from "viem";
import type { ApprovalRequest } from "./request.js";

/** What the officer approves: a request with the country they checked. */
export type Approved = ApprovalRequest & { readonly country: number };

export function approvalTypedData(
  chainId: number,
  identityRegistry: Address,
  r: Pick<Approved, "wallet" | "identity" | "country">,
) {
  return {
    domain: {
      name: "QORA investor approval",
      version: "1",
      chainId,
      verifyingContract: identityRegistry,
    },
    types: {
      InvestorApproval: [
        { name: "wallet", type: "address" },
        { name: "identity", type: "address" },
        { name: "country", type: "uint16" },
      ],
    },
    primaryType: "InvestorApproval",
    message: { wallet: r.wallet, identity: r.identity, country: r.country },
  } as const;
}

/**
 * Who approved exactly this wallet, identity and country, here. When any of the five differs
 * the answer is another address, or undefined.
 */
export async function approvalSigner(
  chainId: number,
  identityRegistry: Address,
  r: ApprovalRequest,
): Promise<Address | undefined> {
  if (!r.approval || r.country === undefined) return undefined;
  const typed = approvalTypedData(chainId, identityRegistry, { ...r, country: r.country });
  return recoverTypedDataAddress({ ...typed, signature: r.approval }).catch(() => undefined);
}
