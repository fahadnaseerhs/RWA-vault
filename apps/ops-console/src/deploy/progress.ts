/**
 * What the Deploy screen remembers between visits (T5.4 rule 4): the plan, each address with
 * its transaction, and the transaction it asked the wallet for last. Public values only.
 */
import type { Address, Hex } from "viem";
import { TX_STEPS, isCreate, type Addresses, type Plan, type TxStep } from "./plan.js";

export interface Done {
  readonly hash: Hex;
  readonly block: number;
  readonly address?: Address;
}

/** Written before the wallet opens, so a closed page can find out what became of it. */
export interface Asked {
  readonly step: TxStep;
  readonly nonce: number;
  readonly block: number;
  /** What was asked for: a mined transaction is recognised by these two. */
  readonly to?: Address;
  readonly dataHash: Hex;
  readonly hash?: Hex;
}

export interface Progress {
  readonly plan: Plan;
  readonly done: Partial<Record<TxStep, Done>>;
  readonly asked?: Asked;
  readonly signatures: readonly { owner: Address; signature: Hex }[];
  /** The file the addresses were saved to. */
  readonly saved?: string;
}

export interface Store {
  load(): Progress | undefined;
  save(p: Progress): void;
  clear(): void;
}

const key = (chainId: number) => `qora-deploy-${chainId}`;

export function browserStore(chainId: number, storage: Storage = window.localStorage): Store {
  return {
    load() {
      const text = storage.getItem(key(chainId));
      return text ? (JSON.parse(text) as Progress) : undefined;
    },
    save: (p) => storage.setItem(key(chainId), JSON.stringify(p)),
    clear: () => storage.removeItem(key(chainId)),
  };
}

export function addressesOf(p: Progress): Partial<Addresses> {
  return Object.fromEntries(
    TX_STEPS.filter(isCreate).flatMap((s) => {
      const a = p.done[s]?.address;
      return a ? [[s, a]] : [];
    }),
  );
}

export const nextStep = (p: Progress): TxStep | undefined => TX_STEPS.find((s) => !p.done[s]);
