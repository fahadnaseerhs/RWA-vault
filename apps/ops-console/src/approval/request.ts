/**
 * The approval request, passed between investor, officer and agent as a link (T5.3a §1). It
 * sits after the `#`, which a browser never sends to a server, and holds public values only.
 */
import { isAddress, isHex, type Address, type Hex } from "viem";

export interface ApprovalRequest {
  readonly chainId: number;
  readonly wallet: Address;
  readonly identity: Address;
  /** ISO 3166-1 number, added by the officer. */
  readonly country?: number;
  /** The officer's signature of the claim, for the identity. */
  readonly signature?: Hex;
  /** The officer's signature of this wallet, identity and country, for the agent. */
  readonly approval?: Hex;
}

export type ParsedRequest = { readonly request: ApprovalRequest } | { readonly problem: string };

const PAGE = "#approve";

export function requestLink(base: string, r: ApprovalRequest): string {
  const q = new URLSearchParams({
    chain: String(r.chainId),
    wallet: r.wallet,
    identity: r.identity,
  });
  if (r.country !== undefined) q.set("country", String(r.country));
  if (r.signature) q.set("signature", r.signature);
  if (r.approval) q.set("approval", r.approval);
  return `${base}${PAGE}?${q}`;
}

/** A country number of ISO 3166-1, or undefined. */
export function countryNumber(text: string): number | undefined {
  const n = /^\d{1,3}$/.test(text.trim()) ? Number(text) : 0;
  return n > 0 ? n : undefined;
}

const isSignature = (text: string) => isHex(text) && text.length === 132;

/** Reads a whole link or just its `#…` part; undefined when it carries no request. */
export function parseRequest(link: string): ParsedRequest | undefined {
  const at = link.indexOf(`${PAGE}?`);
  if (at < 0) return undefined;
  const q = new URLSearchParams(link.slice(at + PAGE.length + 1));
  const chain = q.get("chain") ?? "";
  const wallet = q.get("wallet") ?? "";
  const identity = q.get("identity") ?? "";
  const signature = q.get("signature");
  const approval = q.get("approval");
  const countryText = q.get("country");
  const country = countryText === null ? undefined : countryNumber(countryText);
  if (
    !/^\d+$/.test(chain) ||
    !isAddress(wallet) ||
    !isAddress(identity) ||
    (countryText !== null && country === undefined) ||
    (signature !== null && !isSignature(signature)) ||
    (approval !== null && !isSignature(approval))
  ) {
    return { problem: "This link is not complete. Ask for it again and copy all of it." };
  }
  return {
    request: {
      chainId: Number(chain),
      wallet,
      identity,
      ...(country !== undefined && { country }),
      ...(signature !== null && { signature: signature as Hex }),
      ...(approval !== null && { approval: approval as Hex }),
    },
  };
}
