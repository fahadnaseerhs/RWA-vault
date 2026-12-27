/**
 * The Deploy screen's only contact with the wallet and the chain (T5.4). It sends one
 * transaction at a time, writes down what it asks for before asking, and never sends a step
 * that already happened. It holds no key: the wallet signs everything.
 */
import {
  createPublicClient,
  createWalletClient,
  custom,
  decodeEventLog,
  isAddressEqual,
  keccak256,
  type Address,
  type EIP1193Provider,
  type Hex,
  type PublicClient,
  type Transaction,
  type TransactionReceipt,
} from "viem";
import { ChainRevert, SignerRefused, readable } from "../onboarding/send.js";
import type { DeployHelper } from "./helper-client.js";
import { ownerCalls } from "./owner-calls.js";
import {
  PUBLIC_TEST,
  all,
  isAllowedChain,
  isCreate,
  stepTx,
  type Tx,
  type TxStep,
} from "./plan.js";
import { addressesOf, type Asked, type Done, type Progress, type Store } from "./progress.js";
import {
  PROXY_FACTORY,
  SAFE_CONTRACTS,
  THRESHOLD,
  batchData,
  batchTypedData,
  factoryAbi,
  joinSignatures,
  safeAbi,
  signedBy,
} from "./safe.js";
import { signBatchAs } from "./sign.js";

/** 13 transactions took 13.41 M gas in the T5.4 trial; this leaves room. */
const GAS_NEEDED = 16_000_000n;

export interface StartCheck {
  readonly ok: boolean;
  /** Without it nothing can be deployed. */
  readonly required: boolean;
  readonly text: string;
}

export interface Seat {
  readonly chainId: number;
  /** The account the wallet has in front, if it shares one. */
  readonly account: Address | undefined;
}

export interface Deployer {
  seat(): Promise<Seat>;
  /** Asks the wallet which accounts this page may use. */
  shareAccounts(): Promise<void>;
  startChecks(agent: Address, submitter: Address): Promise<StartCheck[]>;
  /**
   * Looks at the chain again after a visit; settles a transaction that was left open. True
   * when the wallet was asked for one that never came: it may still be showing the request.
   */
  resume(): Promise<boolean>;
  send(step: TxStep): Promise<void>;
  signBatch(): Promise<void>;
  readonly pub: PublicClient;
}

/** The chain no longer holds what was recorded: a practice chain that was started again. */
export class RecordGone extends Error {
  constructor() {
    super(
      "The chain does not hold what this page recorded. A practice chain forgets everything when it is started again. Start a new deployment.",
    );
  }
}

const refuseChain = (chainId: number) =>
  new SignerRefused(
    `The wallet is on network ${chainId}. This page deploys only to the practice copy (31337) and Arbitrum Sepolia (421614). Nothing was sent.`,
  );

/** Reads the network without opening the wallet, and refuses every other one (AC-T5.4-2). */
export async function readChain(provider: EIP1193Provider): Promise<number> {
  const chainId = Number(await provider.request({ method: "eth_chainId" }));
  if (!isAllowedChain(chainId)) throw refuseChain(chainId);
  return chainId;
}

export function deployer(
  provider: EIP1193Provider,
  chainId: number,
  store: Store,
  helper: DeployHelper,
): Deployer {
  const transport = custom(provider);
  const pub = createPublicClient({ transport, pollingInterval: 1000, cacheTime: 0 });
  const wallet = createWalletClient({ transport });

  const seat = async (): Promise<Seat> => {
    const [id, accounts] = await Promise.all([
      provider.request({ method: "eth_chainId" }),
      provider.request({ method: "eth_accounts" }),
    ]);
    return { chainId: Number(id), account: accounts[0] };
  };

  const progress = (): Progress => {
    const p = store.load();
    if (!p) throw new Error("There is no plan yet.");
    return p;
  };

  const receiptOf = (hash: Hex) =>
    pub
      .getTransactionReceipt({ hash })
      .catch((e: Error) => (e.name === "TransactionReceiptNotFoundError" ? null : reject(e)));

  /**
   * Right before the wallet opens: still this network, on practice still the same chain, and
   * on the public network a clean build.
   */
  async function ready(who: readonly Address[], name: string): Promise<Address> {
    const now = await seat();
    if (!isAllowedChain(now.chainId)) throw refuseChain(now.chainId);
    if (now.chainId !== chainId) {
      throw new SignerRefused(
        "The wallet is now on another network. Nothing was sent. Switch it back.",
      );
    }
    const account = now.account;
    if (!account || !who.some((w) => isAddressEqual(w, account))) {
      throw new SignerRefused(`Choose ${name} in the wallet first. Nothing was sent.`);
    }
    if (chainId === PUBLIC_TEST) {
      const problem = await helper.publicProblem();
      if (problem) throw new SignerRefused(`${problem} Nothing was sent.`);
    } else {
      const newest = Object.values(progress().done).at(-1);
      if (newest && !(await receiptOf(newest.hash))) throw new RecordGone();
    }
    return account;
  }

  /** The exact transaction of a step, from the plan and what exists. */
  async function txOf(step: TxStep, p: Progress): Promise<Tx> {
    if (step !== "ownerBatch") return stepTx(step, p.plan, addressesOf(p));
    const valid = await validSignatures(p);
    if (valid.length < THRESHOLD) {
      store.save({ ...p, signatures: valid }); // the others can sign again
      throw new SignerRefused(`Two owners must sign first. Nothing was sent.`);
    }
    return stepTx(step, p.plan, addressesOf(p), joinSignatures(valid.slice(0, THRESHOLD)));
  }

  async function typedBatch(p: Progress) {
    const a = all(addressesOf(p));
    const batch = batchData(ownerCalls(p.plan, a));
    const nonce = await pub.readContract({
      address: a.safe,
      abi: safeAbi,
      functionName: "nonce",
    });
    return batchTypedData(chainId, a.safe, batch, nonce);
  }

  async function validSignatures(p: Progress) {
    const typed = await typedBatch(p);
    const checked = await Promise.all(
      p.signatures.map(async (s) => ((await signedBy(typed, s.signature, p.plan.owners)) ? s : [])),
    );
    return checked.flat();
  }

  const isOurs = (t: Transaction, asked: Asked, agent: Address) =>
    isAddressEqual(t.from, agent) &&
    keccak256(t.input) === asked.dataHash &&
    (asked.to ? !!t.to && isAddressEqual(t.to, asked.to) : !t.to);

  function createdBy(step: TxStep, receipt: TransactionReceipt): Address | undefined {
    if (step !== "safe") return receipt.contractAddress ?? undefined;
    for (const log of receipt.logs) {
      if (!isAddressEqual(log.address, PROXY_FACTORY)) continue;
      return decodeEventLog({ abi: factoryAbi, data: log.data, topics: log.topics }).args.proxy;
    }
    return undefined;
  }

  /** Writes a finished step down. Throws when the chain refused it. */
  async function settle(step: TxStep, receipt: TransactionReceipt) {
    const { asked: _, ...p } = progress();
    if (receipt.status !== "success") {
      store.save(p);
      throw new ChainRevert(undefined);
    }
    const address = isCreate(step) ? createdBy(step, receipt) : undefined;
    if (isCreate(step) && !address) throw new Error(`No address came back for ${step}.`);
    const done: Done = {
      hash: receipt.transactionHash,
      block: Number(receipt.blockNumber),
      ...(address && { address }),
    };
    store.save({ ...p, done: { ...p.done, [step]: done } });
  }

  function forget() {
    const { asked: _, ...p } = progress();
    store.save(p);
  }

  /** Waits for a hash. A wallet can replace it ("speed up", "cancel"), so what was mined counts. */
  async function follow(asked: Asked, hash: Hex) {
    const receipt = await pub.waitForTransactionReceipt({ hash });
    const mined = await pub.getTransaction({ hash: receipt.transactionHash });
    if (!isOurs(mined, asked, progress().plan.agent)) {
      forget();
      throw new SignerRefused("This transaction was cancelled in the wallet. You can try again.");
    }
    await settle(asked.step, receipt);
  }

  /** The agent's transaction with this nonce: the block where the count went past it. */
  async function minedWithNonce(agent: Address, nonce: number, from: bigint) {
    let low = from;
    let high = await pub.getBlockNumber();
    while (low < high) {
      const middle = (low + high) / 2n;
      const count = await pub.getTransactionCount({ address: agent, blockNumber: middle });
      if (count > nonce) high = middle;
      else low = middle + 1n;
    }
    const block = await pub.getBlock({ blockNumber: low, includeTransactions: true });
    return block.transactions.find((t) => isAddressEqual(t.from, agent) && t.nonce === nonce);
  }

  /** What became of the transaction that was asked for last. Afterwards nothing is open. */
  async function settleAsked(asked: Asked) {
    const { agent } = progress().plan;
    if (asked.hash) {
      const known = await pub.getTransaction({ hash: asked.hash }).catch(() => undefined);
      if (known) return follow(asked, asked.hash);
    }
    const count = await pub.getTransactionCount({ address: agent });
    for (let nonce = asked.nonce; nonce < count; nonce++) {
      // It can only be in a later block than the newest one at the time of asking.
      const mined = await minedWithNonce(agent, nonce, BigInt(asked.block) + 1n);
      if (mined && isOurs(mined, asked, agent)) {
        return settle(asked.step, await pub.getTransactionReceipt({ hash: mined.hash }));
      }
    }
    const waiting = await pub.getTransactionCount({ address: agent, blockTag: "pending" });
    if (waiting > count) {
      throw new SignerRefused(
        "The last transaction is still waiting on the network. Wait for it, then load this page again.",
      );
    }
    forget();
  }

  return {
    pub,
    seat,
    async shareAccounts() {
      try {
        await provider
          .request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] })
          .catch((e: { code?: number }) => {
            if (e.code === 4001) throw e;
            // A wallet without this method.
            return provider.request({ method: "eth_requestAccounts" });
          });
      } catch (e) {
        throw (e as { code?: number }).code === 4001
          ? new SignerRefused("You refused this in the wallet. Nothing was sent.")
          : e;
      }
    },
    async startChecks(agent, submitter) {
      const [codes, funds, submitterFunds, price] = await Promise.all([
        Promise.all(SAFE_CONTRACTS.map((address) => pub.getCode({ address }))),
        pub.getBalance({ address: agent }),
        pub.getBalance({ address: submitter }),
        pub.getGasPrice(),
      ]);
      return [
        {
          ok: codes.every((c) => c && c !== "0x"),
          required: true,
          text: "The network has the Safe contracts for the owner wallet",
        },
        {
          ok: funds >= GAS_NEEDED * price,
          required: true,
          text: "The Agent has enough test ETH to pay for the deployment",
        },
        {
          ok: submitterFunds > 0n,
          required: false,
          text: "The Submitter has test ETH, which it needs later to post slips",
        },
      ];
    },
    async resume() {
      const p = store.load();
      if (!p) return false;
      const found = await Promise.all(
        Object.values(p.done).map(async (d) => {
          if (!(await receiptOf(d.hash))) return false;
          const code = d.address && (await pub.getCode({ address: d.address }));
          return !d.address || (!!code && code !== "0x");
        }),
      );
      if (found.includes(false)) throw new RecordGone();
      if (!p.asked) return false;
      await settleAsked(p.asked);
      return !progress().done[p.asked.step];
    },
    async send(step) {
      const before = progress(); // read again: another tab may have gone on
      if (before.done[step]) return;
      if (before.asked) {
        await settleAsked(before.asked);
        if (progress().done[step]) return;
      }
      const { agent } = before.plan;
      try {
        await ready([agent], "the Agent");
        const tx = await txOf(step, progress());
        await pub.estimateGas({ account: agent, ...tx }); // a refusal shows here, unsent
        const [nonce, waiting, block] = await Promise.all([
          pub.getTransactionCount({ address: agent }),
          pub.getTransactionCount({ address: agent, blockTag: "pending" }),
          pub.getBlockNumber(),
        ]);
        if (waiting > nonce) {
          throw new SignerRefused(
            "The Agent has another transaction waiting. Let it finish first. Nothing was sent.",
          );
        }
        const asked: Asked = {
          step,
          nonce,
          block: Number(block),
          ...(tx.to && { to: tx.to }),
          dataHash: keccak256(tx.data),
        };
        store.save({ ...progress(), asked });
        let hash: Hex;
        try {
          hash = await wallet.sendTransaction({ account: agent, chain: null, ...tx });
        } catch (e) {
          const said = readable(e);
          if (said instanceof SignerRefused) forget();
          throw said;
        }
        store.save({ ...progress(), asked: { ...asked, hash } });
        await follow(asked, hash);
      } catch (e) {
        throw readable(e);
      }
    },
    async signBatch() {
      const p = progress();
      const account = await ready(p.plan.owners, "one of the three Owners");
      const typed = await typedBatch(p);
      const { owner, signature } = await signBatchAs({
        pub,
        wallet,
        account,
        owners: p.plan.owners,
        typed,
      });
      const now = progress();
      const others = now.signatures.filter((s) => !isAddressEqual(s.owner, owner));
      store.save({ ...now, signatures: [...others, { owner, signature }] });
    },
  };
}

function reject(e: Error): never {
  throw e;
}
