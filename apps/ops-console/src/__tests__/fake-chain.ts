/** A wallet and a chain in memory, enough for the Deploy screen: one block per transaction. */
import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionResult,
  getContractAddress,
  keccak256,
  toHex,
  type Address,
  type EIP1193Provider,
  type Hex,
} from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { batchTypedData, batchHash, factoryAbi, PROXY_FACTORY, safeAbi } from "../deploy/safe.js";

interface Sent {
  readonly hash: Hex;
  readonly from: Address;
  readonly to: Address | null;
  readonly input: Hex;
  readonly nonce: number;
  readonly block: number;
}

/** The owner wallet of the owner-action tests. */
export const SAFE: Address = "0x5afe5afe5afe5afe5afe5afe5afe5afe5afe5afe";

export class FakeChain {
  chainId = 31337;
  sent: Sent[] = [];
  asked: string[] = [];
  safeNonce = 0n;
  /** What the wallet does with the next transaction. */
  next: "send" | "refuse" | "lose the answer" = "send";
  front: PrivateKeyAccount;
  /** No transaction gets into a block. */
  slow = false;
  /** Addresses with no test ETH. */
  poor: string[] = [];
  /** Accounts the wallet has not shared yet: it answers with none until it is asked. */
  shared = true;
  /** Answers a call that is not to the owner wallet; may throw what a node throws. */
  read: ((to: Address, data: Hex) => Hex) | undefined;
  owners: readonly Address[] = [];
  threshold = 2n;
  private listeners: Record<string, (() => void)[]> = {};

  constructor(readonly accounts: readonly PrivateKeyAccount[]) {
    this.front = accounts[0]!;
  }

  /** Mines a transaction as if another page had sent it. */
  mine(from: Address, to: Address | null, input: Hex): Hex {
    const nonce = this.sent.filter((t) => t.from === from).length;
    const hash = keccak256(toHex(`${from}${nonce}${this.sent.length}`));
    this.sent.push({ hash, from, to, input, nonce, block: this.sent.length + 1 });
    return hash;
  }

  private tx(t: Sent) {
    return {
      ...t,
      nonce: toHex(t.nonce),
      blockNumber: toHex(t.block),
      blockHash: keccak256(toHex(t.block)),
      transactionIndex: "0x0",
      type: "0x2",
      value: "0x0",
      gas: "0x1",
      maxFeePerGas: "0x1",
      maxPriorityFeePerGas: "0x1",
      chainId: toHex(this.chainId),
    };
  }

  private receipt(t: Sent) {
    const made = getContractAddress({ from: t.from, nonce: BigInt(t.nonce) });
    return {
      transactionHash: t.hash,
      blockNumber: toHex(t.block),
      status: "0x1",
      type: "0x2",
      gasUsed: "0x1",
      cumulativeGasUsed: "0x1",
      effectiveGasPrice: "0x1",
      transactionIndex: "0x0",
      contractAddress: t.to ? null : made,
      logs:
        t.to === PROXY_FACTORY
          ? [
              {
                address: PROXY_FACTORY,
                topics: encodeEventTopics({
                  abi: factoryAbi,
                  eventName: "ProxyCreation",
                  args: { proxy: made },
                }),
                data: encodeAbiParameters([{ type: "address" }], [PROXY_FACTORY]),
                blockNumber: toHex(t.block),
                logIndex: "0x0",
                transactionIndex: "0x0",
              },
            ]
          : [],
    };
  }

  private answer(method: string, params: unknown[]): unknown {
    const [a, b] = params as [string, string];
    const block = (tag: string | undefined) =>
      tag?.startsWith("0x") ? Number(tag) : this.sent.length;
    switch (method) {
      case "eth_chainId":
        return toHex(this.chainId);
      case "eth_accounts":
        return this.shared ? [this.front.address] : [];
      case "wallet_requestPermissions":
      case "eth_requestAccounts":
        this.shared = true;
        return [this.front.address];
      case "eth_blockNumber":
        return toHex(this.sent.length);
      case "eth_getTransactionCount":
        return toHex(
          this.sent.filter((t) => t.from.toLowerCase() === a.toLowerCase() && t.block <= block(b))
            .length,
        );
      case "eth_getBalance":
        return this.poor.includes(a) ? "0x0" : toHex(10n ** 18n);
      case "eth_gasPrice":
        return "0x1";
      case "eth_estimateGas":
        return "0x5208";
      case "eth_getCode":
        return "0x60";
      case "eth_getTransactionReceipt": {
        const t = this.sent.find((s) => s.hash === a);
        return t && !this.slow ? this.receipt(t) : null;
      }
      case "eth_getTransactionByHash": {
        const t = this.sent.find((s) => s.hash === a);
        return t
          ? { ...this.tx(t), ...(this.slow && { blockNumber: null, blockHash: null }) }
          : null;
      }
      case "eth_getBlockByNumber":
        return {
          number: toHex(block(a)),
          timestamp: "0x1",
          transactions: this.sent.filter((t) => t.block === block(a)).map((t) => this.tx(t)),
        };
      case "eth_call": {
        const { to, data } = params[0] as { to: Address; data: Hex };
        const other = to.toLowerCase() === SAFE.toLowerCase() ? undefined : this.read?.(to, data);
        if (other) return other;
        const call = decodeFunctionData({ abi: safeAbi, data });
        const { functionName } = call;
        if (functionName === "getOwners") {
          return encodeFunctionResult({
            abi: safeAbi,
            functionName,
            result: [this.owners] as never,
          });
        }
        if (functionName === "getThreshold") {
          return encodeFunctionResult({ abi: safeAbi, functionName, result: this.threshold });
        }
        if (functionName === "execTransaction") {
          return encodeFunctionResult({ abi: safeAbi, functionName, result: true });
        }
        if (call.functionName === "nonce") {
          return encodeFunctionResult({
            abi: safeAbi,
            functionName: "nonce",
            result: this.safeNonce,
          });
        }
        if (call.functionName === "getTransactionHash") {
          return batchHash(batchTypedData(this.chainId, to, call.args[2], call.args[9]));
        }
        throw new Error(`no answer for ${call.functionName}`);
      }
      case "eth_sendTransaction": {
        const t = params[0] as { from: Address; to?: Address; data: Hex };
        if (this.next === "refuse") throw Object.assign(new Error("denied"), { code: 4001 });
        const hash = this.mine(this.front.address, t.to ?? null, t.data);
        if (t.to?.toLowerCase() === SAFE.toLowerCase()) this.safeNonce++;
        if (this.next === "lose the answer") throw new Error("the page was closed");
        return hash;
      }
      default:
        throw Object.assign(new Error(`unknown method ${method}`), { code: -32601 });
    }
  }

  /** The person picks another account, or another network, in the wallet. */
  choose(account: PrivateKeyAccount) {
    this.front = account;
    this.listeners.accountsChanged?.forEach((f) => f());
  }
  move(chainId: number) {
    this.chainId = chainId;
    this.listeners.chainChanged?.forEach((f) => f());
  }

  readonly provider = {
    on: (event: string, f: () => void) => void (this.listeners[event] ??= []).push(f),
    removeListener: (event: string, f: () => void) =>
      void (this.listeners[event] = (this.listeners[event] ?? []).filter((g) => g !== f)),
    request: async ({ method, params = [] }: { method: string; params?: unknown[] }) => {
      this.asked.push(method);
      if (method === "eth_signTypedData_v4") {
        if (this.next === "refuse") throw Object.assign(new Error("denied"), { code: 4001 });
        const t = JSON.parse(params[1] as string) as { types: { EIP712Domain?: unknown } };
        delete t.types.EIP712Domain;
        return this.front.signTypedData(t as never);
      }
      return this.answer(method, params);
    },
  } as unknown as EIP1193Provider;
}
