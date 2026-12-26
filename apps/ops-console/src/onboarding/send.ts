/** How every screen of the console sends: checked first, on the connected network only. */
import {
  BaseError,
  ContractFunctionRevertedError,
  UserRejectedRequestError,
  type Abi,
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  type WalletClient,
} from "viem";
import { describeRevert, type DecodedRevert } from "./logic.js";

/** A write the chain refused, decoded against the M3 ABIs. */
export class ChainRevert extends Error {
  constructor(readonly revert: DecodedRevert | undefined) {
    super(revert?.errorName ?? "reverted");
  }
}

/** The wallet may not, or its owner did not want to. The message is written for that person. */
export class SignerRefused extends Error {}

/** What to tell the person after a failed step. Never hex or a selector (AC-13). */
export function failureSentence(e: unknown, now: bigint): string {
  if (e instanceof SignerRefused) return e.message;
  return describeRevert(e instanceof ChainRevert ? e.revert : undefined, now);
}

/** Turns what viem throws into the two errors above; anything else passes through. */
export function readable(e: unknown): unknown {
  if (!(e instanceof BaseError)) return e;
  if (e.walk((x) => x instanceof UserRejectedRequestError)) {
    return new SignerRefused("You refused this in the wallet. Nothing was sent.");
  }
  const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
  if (!(r instanceof ContractFunctionRevertedError)) return e;
  return new ChainRevert(
    r.data ? { errorName: r.data.errorName, args: r.data.args as readonly unknown[] } : undefined,
  );
}

/**
 * Sends one transaction and waits for its receipt. A browser wallet can be moved to another
 * network at any time, so the network is read again right before.
 */
export async function sendChecked(
  pub: PublicClient,
  chainId: number,
  send: () => Promise<Hex>,
): Promise<TransactionReceipt> {
  try {
    if ((await pub.getChainId()) !== chainId) {
      throw new SignerRefused(
        "The wallet is now on another network. Nothing was sent. Switch it back, or load this page again.",
      );
    }
    const receipt = await pub.waitForTransactionReceipt({ hash: await send() });
    if (receipt.status === "reverted") throw new ChainRevert(undefined);
    return receipt;
  } catch (e) {
    throw readable(e);
  }
}

/** A `write(address, abi, functionName, args)` that simulates before it sends. */
export function writer(pub: PublicClient, wallet: WalletClient, chainId: number, signer: Address) {
  return async (
    address: Address,
    abi: Abi,
    functionName: string,
    args: unknown[],
  ): Promise<Hex> => {
    const receipt = await sendChecked(pub, chainId, async () => {
      const { request } = await pub.simulateContract({
        address,
        abi,
        functionName,
        args,
        account: wallet.account ?? signer,
      });
      return wallet.writeContract({ ...request, chain: null } as never);
    });
    return receipt.transactionHash;
  };
}
