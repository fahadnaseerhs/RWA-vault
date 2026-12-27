/**
 * Screen S5's only contact with the wallet and the chain: it reads the owner wallet, asks for
 * one owner's signature, and sends one transaction once two owners signed. The owner wallet
 * itself checks both signatures again. It works on every network that has a deployment.
 */
import type { Address, Hex } from "viem";
import {
  THRESHOLD,
  batchData,
  batchTypedData,
  joinSignatures,
  safeAbi,
  signedBy,
  MULTI_SEND_CALL_ONLY,
} from "../deploy/safe.js";
import { signBatchAs } from "../deploy/sign.js";
import { openWallet, signerRole, type SignerChoice } from "../onboarding/chain.js";
import type { Deployment } from "../onboarding/deployments.js";
import { ZERO_ADDRESS } from "../onboarding/logic.js";
import { ChainRevert, SignerRefused, readable, writer, type OnSent } from "../onboarding/send.js";
import {
  AGENT_PLACES,
  actionCalls,
  actionProblem,
  placesOf,
  type AgentPlace,
  type OwnerAction,
} from "./action.js";
import type { OwnerRequest } from "./request.js";

export interface OwnersChain {
  readonly chainId: number;
  readonly deployment: Deployment;
  readonly signer: Address;
  readonly owners: readonly Address[];
  /** The owner wallet's turn number now. */
  nonce(): Promise<bigint>;
  /** The contracts on which `who` is an agent. */
  agentOn(who: Address): Promise<AgentPlace[]>;
  /** Throws, in words, when the chain would refuse this action now. Signs and sends nothing. */
  check(action: OwnerAction): Promise<void>;
  /** The owners whose signatures in `r` count, each once. */
  signers(r: OwnerRequest): Promise<Address[]>;
  sign(r: OwnerRequest): Promise<Hex>;
  carryOut(r: OwnerRequest, onSent?: OnSent): Promise<Hex>;
}

export const USED =
  "This action was already carried out, or another action took its turn. Look at the chain, and prepare it again if it is still needed.";

const REFUSED: Record<string, string> = {
  AssetNotRegistered: "This lot is not registered yet. The agent registers it first.",
  AssetNotFrozen: "This lot is not frozen.",
  AssetAlreadyHasToken: "This lot already has its token.",
  TokenAlreadyBound: "This token already belongs to another lot.",
  AgentUnchanged: "The list of agents has changed since. Prepare this action again.",
  SubmitterUnchanged: "Nothing would change: check whether this wallet is a submitter.",
  InvalidAttestationSource: "There is no contract at this address.",
};

const same = (a: Address, b: Address) => a.toLowerCase() === b.toLowerCase();

export async function connectOwners(
  choice: SignerChoice,
  deploymentFor: (chainId: number) => Deployment | undefined,
): Promise<OwnersChain> {
  const { pub, wallet, chainId, deployment: d, signer } = await openWallet(choice, deploymentFor);
  const safe = { address: d.owner, abi: safeAbi } as const;
  const code = await pub.getCode({ address: d.owner });
  const [owners, threshold] =
    !code || code === "0x"
      ? [[], 0n]
      : await Promise.all([
          pub.readContract({ ...safe, functionName: "getOwners" }),
          pub.readContract({ ...safe, functionName: "getThreshold" }),
        ]).catch((e: unknown) => {
          const said = readable(e);
          if (said instanceof ChainRevert) return [[], 0n] as const;
          throw said;
        });
  if (owners.length !== 3 || threshold !== BigInt(THRESHOLD)) {
    throw new SignerRefused(
      "The contracts on this network are not owned by a 2 of 3 owner wallet, so there is nothing to approve here.",
    );
  }
  if (!owners.some((o) => same(o, signer))) {
    const role = signerRole(signer, d);
    throw new SignerRefused(
      `This page needs the wallet of one of the three owners. ${
        role ? `You connected the ${role}.` : "The wallet you connected is not one of them."
      } Nothing was sent.`,
    );
  }

  const write = writer(pub, wallet, chainId, signer);
  const account = wallet.account ?? signer;
  const typedOf = (r: OwnerRequest) =>
    batchTypedData(chainId, d.owner, batchData(actionCalls(r.action, d)), r.nonce);

  const nonce = () => pub.readContract({ ...safe, functionName: "nonce" });

  /** The network and the turn, right before the wallet opens. */
  async function ready(r: OwnerRequest) {
    if (r.chainId !== chainId || (await pub.getChainId()) !== chainId) {
      throw new SignerRefused(
        "The wallet or this link is on another network. Nothing was signed or sent.",
      );
    }
    const now = await nonce();
    if (now > r.nonce) throw new SignerRefused(USED);
    if (now < r.nonce) {
      throw new SignerRefused("Another owner action has to be carried out before this one.");
    }
  }

  async function check(action: OwnerAction) {
    const problem = actionProblem(action, d, owners);
    if (problem) throw new SignerRefused(problem);
    try {
      for (const { to, abi, functionName, args } of actionCalls(action, d)) {
        await pub.simulateContract({ address: to, abi, functionName, args, account: d.owner });
      }
    } catch (e) {
      const said = readable(e);
      const name = said instanceof ChainRevert ? said.revert?.errorName : undefined;
      throw name && REFUSED[name] ? new SignerRefused(REFUSED[name]) : said;
    }
  }

  async function valid(r: OwnerRequest) {
    const typed = typedOf(r);
    const found = new Map<Address, Hex>();
    for (const signature of r.signatures) {
      const owner = await signedBy(typed, signature, owners);
      if (owner) found.set(owner, signature);
    }
    return [...found].map(([owner, signature]) => ({ owner, signature }));
  }

  return {
    chainId,
    deployment: d,
    signer,
    owners,
    nonce,
    check,
    async agentOn(who) {
      const places = placesOf(d);
      const is = await Promise.all(
        AGENT_PLACES.map((p) => {
          const [, address, abi] = places[p];
          return pub.readContract({ address, abi, functionName: "isAgent", args: [who] });
        }),
      );
      return AGENT_PLACES.filter((_, i) => is[i]);
    },
    signers: async (r) => (await valid(r)).map((v) => v.owner),
    async sign(r) {
      await ready(r);
      await check(r.action);
      const typed = typedOf(r);
      return (await signBatchAs({ pub, wallet, account, owners, typed })).signature;
    },
    async carryOut(r, onSent) {
      await ready(r);
      const signed = await valid(r);
      if (signed.length < THRESHOLD) {
        throw new SignerRefused("Two owners must sign first. Nothing was sent.");
      }
      await check(r.action);
      const m = typedOf(r).message;
      return write(
        d.owner,
        safeAbi,
        "execTransaction",
        [
          MULTI_SEND_CALL_ONLY,
          m.value,
          m.data,
          m.operation,
          m.safeTxGas,
          m.baseGas,
          m.gasPrice,
          ZERO_ADDRESS,
          ZERO_ADDRESS,
          joinSignatures(signed.slice(0, THRESHOLD)),
        ],
        onSent,
      );
    },
  };
}
