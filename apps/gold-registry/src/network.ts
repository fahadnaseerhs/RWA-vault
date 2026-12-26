/**
 * Which chain this page shows. One build shows one chain: VITE_CHAIN_ID, or the practice chain
 * (31337). Addresses come from contracts/deployments/<chainid>.json, written by DeployM3.
 */
import { explorerUrl } from "@rwa-vault/ui";
import type { Address } from "viem";

export interface Deployment {
  readonly chainId: number;
  readonly deployBlock?: number;
  readonly assetRegistry: Address;
  readonly token: Address;
}

const RPC: Record<number, string> = {
  31337: "http://127.0.0.1:8545",
  421614: "https://sepolia-rollup.arbitrum.io/rpc",
};

const files = import.meta.glob<Deployment>("../../../contracts/deployments/*.json", {
  eager: true,
  import: "default",
});

export const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID ?? 31337);
export const RPC_URL: string | undefined = import.meta.env.VITE_RPC_URL ?? RPC[CHAIN_ID];

export function deploymentFor(
  chainId: number,
  all: Record<string, Deployment> = files,
): Deployment | undefined {
  return Object.values(all).find((d) => d.chainId === chainId);
}

/** The address page of the network's explorer; the practice chain has none. */
export function explorerLink(chainId: number, address: Address): string | undefined {
  return explorerUrl(chainId, "address", address);
}
