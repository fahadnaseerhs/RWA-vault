/** How every screen of the console sends: checked first, on the connected network only. */
import {
  BaseError,
  ContractFunctionRevertedError,
  HttpRequestError,
  InternalRpcError,
  TimeoutError,
  UnknownRpcError,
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

/** How far a transaction had come when the network stopped answering. */
export type Reached = "nothing" | "asked" | "sent";

const LOST: Record<Reached, string> = {
  nothing:
    "The network could not be reached. Nothing was sent. Check the connection, then try again.",
  asked:
    "The network stopped answering during sending. This may have been sent. Wait until this page can read the chain again, and look before you try again.",
  sent: "This was sent, but the network has not confirmed it. Check the transaction number below before you try again.",
};

/** The chain never answered. Not a refusal: the message says whether anything was sent. */
export class ConnectionLost extends Error {
  constructor(readonly reached: Reached) {
    super(LOST[reached]);
  }
}

/** Gets the transaction number as soon as there is one, before the receipt. */
export type OnSent = (hash: Hex) => void;

/** What to tell the person after a failed step. Never hex or a selector (AC-13). */
export function failureSentence(e: unknown, now: bigint): string {
  if (e instanceof SignerRefused || e instanceof ConnectionLost) return e.message;
  return describeRevert(e instanceof ChainRevert ? e.revert : undefined, now);
}

/** No answer, whether this page asked the node or the wallet did. */
const isLost = (x: unknown) =>
  x instanceof HttpRequestError ||
  x instanceof TimeoutError ||
  x instanceof InternalRpcError ||
  x instanceof UnknownRpcError;

/** Turns what viem throws into the errors above; anything else passes through. */
export function readable(e: unknown, reached: Reached = "nothing"): unknown {
  if (!(e instanceof BaseError)) return e;
  if (e.walk((x) => x instanceof UserRejectedRequestError)) {
    return new SignerRefused("You refused this in the wallet. Nothing was sent.");
  }
  const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
  if (!(r instanceof ContractFunctionRevertedError)) {
    // Once it is sent, only the receipt can say that it was refused.
    return reached === "sent" || e.walk(isLost) ? new ConnectionLost(reached) : e;
  }
  return new ChainRevert(
    r.data ? { errorName: r.data.errorName, args: r.data.args as readonly unknown[] } : undefined,
  );
}

/**
 * Sends one transaction and waits for its receipt. A browser wallet can be moved to another
 * network at any time, so the network is read again right before. `send` calls `asking` when
 * it turns to the wallet: from then on nobody can promise that nothing was sent.
 */
export async function sendChecked(
  pub: PublicClient,
  chainId: number,
  send: (asking: () => void) => Promise<Hex>,
  onSent?: OnSent,
): Promise<TransactionReceipt> {
  let reached: Reached = "nothing";
  try {
    if ((await pub.getChainId()) !== chainId) {
      throw new SignerRefused(
        "The wallet is now on another network. Nothing was sent. Switch it back, or load this page again.",
      );
    }
    const hash = await send(() => (reached = "asked"));
    reached = "sent";
    onSent?.(hash);
    const receipt = await pub.waitForTransactionReceipt({ hash });
    if (receipt.status === "reverted") throw new ChainRevert(undefined);
    return receipt;
  } catch (e) {
    throw readable(e, reached);
  }
}

/** A `write(address, abi, functionName, args)` that simulates before it sends. */
export function writer(pub: PublicClient, wallet: WalletClient, chainId: number, signer: Address) {
  return async (
    address: Address,
    abi: Abi,
    functionName: string,
    args: unknown[],
    onSent?: OnSent,
  ): Promise<Hex> => {
    const receipt = await sendChecked(
      pub,
      chainId,
      async (asking) => {
        const { request } = await pub.simulateContract({
          address,
          abi,
          functionName,
          args,
          account: wallet.account ?? signer,
        });
        asking();
        return wallet.writeContract({ ...request, chain: null } as never);
      },
      onSent,
    );
    return receipt.transactionHash;
  };
}
