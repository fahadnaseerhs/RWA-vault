/**
 * One owner action on its way between the owners, as a link. It sits after the `#`, which a
 * browser never sends to a server, and holds public values only. It carries the action in
 * words, not call data: every reader builds the data again.
 */
import { MAX_ASSET_ID_LENGTH, PATTERNS } from "@rwa-vault/types";
import { getAddress, isAddress, isHex, size, type Hex } from "viem";
import { ACTIONS, AGENT_PLACES, type ActionKind, type OwnerAction } from "./action.js";

export interface OwnerRequest {
  readonly chainId: number;
  /** The owner wallet's turn number. A signature counts for one turn only. */
  readonly nonce: bigint;
  readonly action: OwnerAction;
  readonly signatures: readonly Hex[];
}

const PAGE = "#owners";
const MAX_HOURS = 365 * 24; // MAX_VALUATION_WINDOW in IAssetRegistry.sol
const LOT = new RegExp(PATTERNS.assetId, "u");

export const isLotName = (lot: string) => lot.length <= MAX_ASSET_ID_LENGTH && LOT.test(lot);
/** A whole number of hours the registry accepts, or undefined. */
export function hoursOf(text: string): number | undefined {
  const n = /^\d{1,4}$/.test(text.trim()) ? Number(text) : 0;
  return n > 0 && n <= MAX_HOURS ? n : undefined;
}

export function ownerLink(base: string, r: OwnerRequest): string {
  const { action: a } = r;
  const q = new URLSearchParams({
    chain: String(r.chainId),
    nonce: String(r.nonce),
    do: a.kind,
  });
  if ("lot" in a) q.set("lot", a.lot);
  if ("hours" in a) q.set("hours", String(a.hours));
  if ("address" in a) q.set("address", a.address);
  if ("on" in a) q.set("on", a.on.join(" "));
  for (const s of r.signatures) q.append("sig", s);
  return `${base}${PAGE}?${q}`;
}

function readAction(q: URLSearchParams): OwnerAction | undefined {
  const kind = q.get("do") ?? "";
  if (!Object.hasOwn(ACTIONS, kind)) return undefined;
  const k = kind as ActionKind;
  if (k === "bind" || k === "unfreeze") {
    const lot = q.get("lot") ?? "";
    return isLotName(lot) ? { kind: k, lot } : undefined;
  }
  if (k === "window") {
    const hours = hoursOf(q.get("hours") ?? "");
    return hours ? { kind: k, hours } : undefined;
  }
  const given = q.get("address") ?? "";
  if (!isAddress(given)) return undefined;
  const address = getAddress(given);
  if (k !== "addAgent" && k !== "removeAgent") return { kind: k, address };
  const on = (q.get("on") ?? "").split(" ");
  const known = AGENT_PLACES.filter((p) => on.includes(p));
  return known.length === on.length ? { kind: k, address, on: known } : undefined;
}

/** Reads a whole link or just its `#…` part; undefined when it carries no action. */
export function parseOwnerLink(
  link: string,
): { readonly request: OwnerRequest } | { readonly problem: string } | undefined {
  const at = link.indexOf(`${PAGE}?`);
  if (at < 0) return undefined;
  const q = new URLSearchParams(link.slice(at + PAGE.length + 1));
  const chain = q.get("chain") ?? "";
  const nonce = q.get("nonce") ?? "";
  const signatures = q.getAll("sig");
  const action = readAction(q);
  if (
    !action ||
    !/^\d{1,9}$/.test(chain) ||
    !/^\d{1,18}$/.test(nonce) ||
    !signatures.every((s) => isHex(s) && size(s) === 65)
  ) {
    return { problem: "This link is not complete. Ask for it again and copy all of it." };
  }
  return {
    request: {
      chainId: Number(chain),
      nonce: BigInt(nonce),
      action,
      signatures: signatures as Hex[],
    },
  };
}
