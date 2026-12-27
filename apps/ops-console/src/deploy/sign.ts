/** One owner's signature of a batch for the 2-of-3 owner wallet; used by S7 and S5. */
import type { Account, Address, Hex, PublicClient, WalletClient } from "viem";
import { SignerRefused, readable } from "../onboarding/send.js";
import { batchHash, normalise, safeAbi, signedBy, type BatchTypedData } from "./safe.js";

export async function signBatchAs(p: {
  pub: PublicClient;
  wallet: WalletClient;
  account: Account | Address;
  owners: readonly Address[];
  typed: BatchTypedData;
}): Promise<{ owner: Address; signature: Hex }> {
  const { typed } = p;
  const { message: m } = typed;
  // The wallet and the owner contract must mean the same thing by this signature.
  const onChain = await p.pub.readContract({
    address: typed.domain.verifyingContract,
    abi: safeAbi,
    functionName: "getTransactionHash",
    args: [
      m.to,
      m.value,
      m.data,
      m.operation,
      m.safeTxGas,
      m.baseGas,
      m.gasPrice,
      m.gasToken,
      m.refundReceiver,
      m.nonce,
    ],
  });
  if (onChain !== batchHash(typed)) {
    throw new SignerRefused("The owner wallet expects other data. Nothing was signed.");
  }
  let signature: Hex;
  try {
    signature = normalise(await p.wallet.signTypedData({ account: p.account, ...typed }));
  } catch (e) {
    throw readable(e);
  }
  const owner = await signedBy(typed, signature, p.owners);
  if (!owner) {
    throw new SignerRefused("This signature is not from one of the three Owners. Not used.");
  }
  return { owner, signature };
}
