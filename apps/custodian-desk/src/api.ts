/** What the page may ask the signing program (`scripts/custodian/desk.mjs`). It has no other contact. */

export interface Bar {
  readonly serial: string;
  readonly refiner: string;
  readonly gross: string;
  readonly fineness: string;
}

export interface Weighing {
  readonly asset: string;
  readonly bars: readonly Bar[];
  readonly scale: string;
  readonly calibrated: string;
  readonly reason: string;
}

/** Fine weights are whole numbers of 10^-18 g, as text. Times are Unix seconds. */
export interface PastSlip {
  readonly seq: number;
  readonly fine: string;
  readonly valuationTs: number;
}

export interface LotToday {
  readonly asset: string;
  /** The registry's state number. */
  readonly state: number;
  /** How the slip book and the chain compare, by the name the program gives it. */
  readonly check: string;
  /** Slips that are signed, or only numbered, and not on the chain. */
  readonly open: readonly number[];
  readonly now?: number;
  readonly nextSeq?: number;
  readonly chainSeq?: number;
  readonly last?: PastSlip;
  readonly posted?: boolean;
  readonly validUntil?: number;
  /** A cancelled slip that is on the chain. */
  readonly alarm?: { readonly seq: number; readonly cancelled: string; readonly onChain: string };
}

export interface KeyState {
  readonly hash: string;
  /** The key the operator's side uses now. */
  readonly registered?: string;
  readonly isRegistered: boolean;
}

export interface Status {
  readonly chainId: number;
  readonly key?: KeyState;
  readonly lots: readonly LotToday[];
  /** The lot the contracts were made for, when it is not on the desk's list. */
  readonly suggestion?: string;
  readonly problem?: { readonly code: string; readonly message: string };
}

export interface Review extends PastSlip {
  readonly id: string;
  readonly asset: string;
  readonly bars: number;
  readonly reason?: string;
  readonly last?: PastSlip;
}

export interface SlipFile {
  readonly asset: string;
  readonly seq: number;
  readonly name: string;
  readonly text: string;
}

export type Signed =
  | { readonly signed: true; readonly slip: SlipFile }
  | { readonly signed: false; readonly review: Review };

export interface BookSlip extends PastSlip {
  readonly status?: string;
  readonly reason?: string;
  readonly mark: "match" | "different" | "absent" | "unknown" | "unchecked";
}

export interface Desk {
  status(): Promise<Status>;
  createKey(): Promise<unknown>;
  registerKey(replaces: string | undefined): Promise<unknown>;
  addLot(asset: string): Promise<unknown>;
  total(bars: readonly Bar[]): Promise<{ readonly fine: string }>;
  review(w: Weighing): Promise<Review>;
  sign(id: string): Promise<Signed>;
  cancel(asset: string, seq: number, reason: string): Promise<unknown>;
  acknowledge(asset: string, seq: number, reason: string): Promise<unknown>;
  book(asset: string): Promise<{ readonly asset: string; readonly slips: readonly BookSlip[] }>;
  slipFile(asset: string, seq: number): Promise<SlipFile>;
}

/** The message is written for the person at the desk. */
export class DeskError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const SILENT =
  "The signing program does not answer. Look at its window: it must stay open. If you were signing or cancelling, open the slip book before you try again.";

export function httpDesk(code: string): Desk {
  async function ask<T>(path: string, body?: unknown): Promise<T> {
    let res: Response;
    let said: unknown;
    try {
      res = await fetch(`/api/${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { "x-desk-code": code, "content-type": "application/json" },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      said = await res.json();
    } catch {
      throw new DeskError(SILENT);
    }
    if (res.ok) return said as T;
    const { error, code: name } = said as { error?: string; code?: string };
    throw new DeskError(error ?? SILENT, name, res.status);
  }
  const query = (q: Record<string, string>) => new URLSearchParams(q).toString();
  return {
    status: () => ask("status"),
    createKey: () => ask("key", {}),
    registerKey: (replaces) => ask("register", { replaces }),
    addLot: (asset) => ask("lots", { asset }),
    total: (bars) => ask("total", { bars }),
    review: (w) => ask("review", w),
    sign: (id) => ask("sign", { id }),
    cancel: (asset, seq, reason) => ask("cancel", { asset, seq, reason }),
    acknowledge: (asset, seq, reason) => ask("acknowledge", { asset, seq, reason }),
    book: (asset) => ask(`book?${query({ asset })}`),
    slipFile: (asset, seq) => ask(`slip?${query({ asset, seq: String(seq) })}`),
  };
}
