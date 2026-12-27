/**
 * DBG-15: one named error for "the chain cannot be reached", shared by `m3:custodian` and
 * `m3:attest`. An RPC URL often carries an API key (in its path, query or user part), so only
 * scheme and host are ever printed, and no viem error, whose text repeats the URL, gets through.
 */
import { setTimeout as sleep } from "node:timers/promises";
import {
  HttpRequestError,
  TimeoutError,
  TransactionReceiptNotFoundError,
  WaitForTransactionReceiptTimeoutError,
} from "viem";
import { RpcTransportError, redactUrl } from "../onboard/lib.mjs";
import { CustodianError, EXIT } from "./book.mjs";

function findCause(error, predicate) {
  const seen = new Set();
  for (let e = error; e instanceof Error && !seen.has(e); e = e.cause) {
    if (predicate(e)) return e;
    seen.add(e);
  }
  return undefined;
}

/**
 * The receipt of `hash`, once it is mined. viem 2.21's own `waitForTransactionReceipt` leaves its
 * timer (and, after a timeout, its polling) running, which keeps the finished command alive.
 */
export async function waitForReceipt(client, hash, { timeoutMs = 180_000, pollMs = 1_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await client.getTransactionReceipt({ hash });
    } catch (e) {
      if (!(e instanceof TransactionReceiptNotFoundError)) throw e;
    }
    if (Date.now() >= deadline) throw new WaitForTransactionReceiptTimeoutError({ hash });
    await sleep(pollMs);
  }
}

/** Runs `fn`, turning a failed connection to `rpcUrl` into `RpcUnreachable` (exit 5). */
export async function withRpc(rpcUrl, fn) {
  try {
    return await fn();
  } catch (e) {
    const late = findCause(e, (x) => x instanceof WaitForTransactionReceiptTimeoutError);
    if (late) {
      throw new CustodianError(
        "TransactionNotConfirmed",
        EXIT.CHAIN,
        "the transaction was sent but not mined in time; check its hash before you run this again",
      );
    }
    const lost = findCause(
      e,
      (x) =>
        x instanceof RpcTransportError ||
        x instanceof HttpRequestError ||
        x instanceof TimeoutError,
    );
    if (!lost) throw e;
    const why = lost.status ? `answered HTTP ${lost.status}` : "did not answer";
    throw new CustodianError(
      "RpcUnreachable",
      EXIT.CHAIN,
      `the RPC at ${redactUrl(rpcUrl)} ${why}. Check that the node is running and that --rpc-url or M3_RPC_URL is right`,
    );
  }
}
