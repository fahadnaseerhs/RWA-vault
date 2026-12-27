/**
 * Reads the gold registry from the chain, and nothing else: no wallet, no server, no write.
 * All figures of one reading come from the same block, so they always agree with each other.
 */
import { assetRegistryAbi, tokenAbi } from "@rwa-vault/types";
import type { LotState } from "@rwa-vault/ui";
import {
  createPublicClient,
  http,
  parseAbiItem,
  type Abi,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import type { Deployment } from "./network.js";

const STATES: readonly LotState[] = ["UNREGISTERED", "PENDING", "LIVE", "FROZEN"];
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const ZERO_HASH = `0x${"0".repeat(64)}`;
const REGISTERED = parseAbiItem(
  "event AssetRegistered(bytes32 indexed assetId, string assetRef, bytes32 metadataHash)",
);

export interface Lot {
  readonly id: Hex;
  readonly name: string;
  readonly state: LotState;
  /** Fine grams × 10^18 in the last slip the registry accepted. */
  readonly reserve: bigint;
  /** Fine grams × 10^18: the token's total supply. */
  readonly issued: bigint;
  /** Number of the last accepted slip; 0 when none. */
  readonly slip: bigint;
  /** The valuation time inside that slip, Unix seconds. */
  readonly slipTime: bigint;
  /** The slip counts for this many seconds. */
  readonly window: bigint;
  /** A slip was accepted and is now too old to mint on. */
  readonly stale: boolean;
  readonly token: Address | undefined;
  readonly metadataHash: Hex;
}

export interface Reading {
  readonly block: bigint;
  /** The time of that block, Unix seconds. */
  readonly time: bigint;
  readonly source: Address;
  readonly lots: readonly Lot[];
  /** False when the node refused the search for lots, so some may be missing. */
  readonly complete: boolean;
}

/** The same rule as `AssetLiveModule.moduleCheck` (ADR 0021). Age equal to the window passes. */
export function isStale(slip: bigint, slipTime: bigint, window: bigint, now: bigint): boolean {
  if (slip === 0n) return false;
  return window === 0n || slipTime > now || now - slipTime > window;
}

export class WrongChain extends Error {}

export async function readRegistry(client: PublicClient, d: Deployment): Promise<Reading> {
  const chainId = await client.getChainId();
  if (chainId !== d.chainId) throw new WrongChain(`expected chain ${d.chainId}, found ${chainId}`);
  const { number: blockNumber, timestamp: time } = await client.getBlock();
  const read = <T>(address: Address, abi: Abi, functionName: string, args: unknown[] = []) =>
    client.readContract({ address, abi, functionName, args, blockNumber }) as Promise<T>;
  const registry = <T>(functionName: string, ...args: unknown[]) =>
    read<T>(d.assetRegistry, assetRegistryAbi, functionName, args);

  const [source, bound, found] = await Promise.all([
    registry<Address>("attestationSource"),
    registry<Hex>("assetOfToken", d.token),
    client
      .getLogs({
        address: d.assetRegistry,
        event: REGISTERED,
        fromBlock: BigInt(d.deployBlock ?? 0),
        toBlock: blockNumber,
        strict: true,
      })
      .then((logs) => logs.map((l) => l.args.assetId))
      .catch(() => undefined),
  ]);
  const ids = new Set<Hex>(found);
  if (bound !== ZERO_HASH) ids.add(bound);

  const lots = await Promise.all(
    [...ids].map(async (id): Promise<Lot> => {
      const [name, state, reserve, slip, slipTime, window, token, metadataHash] = await Promise.all(
        [
          registry<string>("assetRefOf", id),
          registry<number>("stateOf", id),
          registry<bigint>("reserveOf", id),
          registry<bigint>("lastSequenceOf", id),
          registry<bigint>("valuationTsOf", id),
          registry<bigint>("valuationWindowOf", id),
          registry<Address>("tokenOf", id),
          registry<Hex>("metadataHashOf", id),
        ],
      );
      const hasToken = token !== ZERO_ADDRESS;
      return {
        id,
        name,
        state: STATES[state]!,
        reserve,
        issued: hasToken ? await read<bigint>(token, tokenAbi, "totalSupply") : 0n,
        slip,
        slipTime,
        window,
        stale: isStale(slip, slipTime, window, time),
        token: hasToken ? token : undefined,
        metadataHash,
      };
    }),
  );
  return { block: blockNumber, time, source, lots, complete: found !== undefined };
}

export function registryClient(rpcUrl: string): PublicClient {
  return createPublicClient({ transport: http(rpcUrl, { batch: true }) });
}
