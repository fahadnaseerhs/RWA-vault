/**
 * What the three owners can approve on screen S5: the owner calls of T5.2 §2 and nothing else.
 * No transfer, burn, recovery or change of owner is here. The words on the screen and the call
 * data come from the same action, so an owner never signs something other than what they read.
 */
import {
  assetIdOf,
  assetRegistryAbi,
  custodianAttestationSourceAbi,
  identityRegistryAbi,
  tokenAbi,
} from "@rwa-vault/types";
import { encodeFunctionData, type Abi, type Address, type Hex } from "viem";
import type { Deployment } from "../onboarding/deployments.js";

/** The three contracts that each keep their own list of agents. */
export const AGENT_PLACES = ["registry", "investors", "token"] as const;
export type AgentPlace = (typeof AGENT_PLACES)[number];

export type OwnerAction =
  | { readonly kind: "bind" | "unfreeze"; readonly lot: string }
  | { readonly kind: "window"; readonly hours: number }
  | {
      readonly kind: "source" | "addSubmitter" | "removeSubmitter";
      readonly address: Address;
    }
  | {
      readonly kind: "addAgent" | "removeAgent";
      readonly address: Address;
      readonly on: readonly AgentPlace[];
    };
export type ActionKind = OwnerAction["kind"];

export const ACTIONS: Record<ActionKind, { readonly name: string; readonly effect: string }> = {
  bind: {
    name: "Connect the token to its lot",
    effect:
      "The token of this deployment will stand for this lot, for good. Without it the lot cannot be admitted.",
  },
  unfreeze: {
    name: "Make a frozen lot LIVE again",
    effect: "New tokens can be created for this lot again. Make sure the doubt is settled first.",
  },
  window: {
    name: "Change how long a slip counts",
    effect:
      "New tokens can be created only while the last custodian slip is younger than this. It counts for every lot at once.",
  },
  source: {
    name: "Change where slips are read from",
    effect:
      "The registry will trust this contract for every reserve. A wrong contract can invent gold: check the address with the others.",
  },
  addSubmitter: {
    name: "Add a submitter",
    effect: "This wallet will be able to post custodian slips.",
  },
  removeSubmitter: {
    name: "Remove a submitter",
    effect: "This wallet will no longer be able to post custodian slips.",
  },
  addAgent: {
    name: "Add an agent",
    effect:
      "This wallet will be able to admit and freeze lots, register investors, and create and burn tokens.",
  },
  removeAgent: {
    name: "Remove an agent",
    effect: "This wallet loses every agent right on the contracts below, all at once.",
  },
};

export function actionTitle(a: OwnerAction): string {
  switch (a.kind) {
    case "bind":
      return `Connect the token to ${a.lot}`;
    case "unfreeze":
      return `Make ${a.lot} LIVE again`;
    case "window":
      return `Accept a custodian slip for ${a.hours} ${a.hours === 1 ? "hour" : "hours"}`;
    default:
      return ACTIONS[a.kind].name;
  }
}

export interface ActionCall {
  readonly contract: string;
  readonly to: Address;
  readonly abi: Abi;
  readonly functionName: string;
  readonly args: readonly unknown[];
  readonly data: Hex;
}

function call(
  contract: string,
  to: Address,
  abi: Abi,
  functionName: string,
  args: readonly unknown[],
): ActionCall {
  const data = encodeFunctionData({ abi, functionName, args });
  return { contract, to, abi, functionName, args, data };
}

export const placesOf = (d: Deployment) =>
  ({
    registry: ["Lot registry", d.assetRegistry, assetRegistryAbi],
    investors: ["Investor list", d.identityRegistry, identityRegistryAbi],
    token: ["Token", d.token, tokenAbi],
  }) as const satisfies Record<AgentPlace, readonly [string, Address, Abi]>;

export function actionCalls(a: OwnerAction, d: Deployment): ActionCall[] {
  const registry = (name: string, ...args: unknown[]) =>
    call("Lot registry", d.assetRegistry, assetRegistryAbi, name, args);
  const slips = (name: string, who: Address) =>
    call("Slip record", d.attestationSource, custodianAttestationSourceAbi, name, [who]);
  switch (a.kind) {
    case "bind":
      return [registry("setTokenFor", assetIdOf(a.lot), d.token)];
    case "unfreeze":
      return [registry("unfreeze", assetIdOf(a.lot))];
    case "window":
      return [registry("setValuationWindow", BigInt(a.hours * 3600))];
    case "source":
      return [registry("setAttestationSource", a.address)];
    case "addSubmitter":
    case "removeSubmitter":
      return [slips(a.kind, a.address)];
    case "addAgent":
    case "removeAgent": {
      const places = placesOf(d);
      return AGENT_PLACES.filter((p) => a.on.includes(p)).map((p) => {
        const [name, to, abi] = places[p];
        return call(name, to, abi, a.kind, [a.address]);
      });
    }
  }
}

/** Why this action makes no sense for this deployment, before the chain is asked. */
export function actionProblem(
  a: OwnerAction,
  d: Deployment,
  owners: readonly Address[],
): string | undefined {
  if (a.kind === "addSubmitter" || a.kind === "addAgent") {
    const others = [d.owner, ...owners, a.kind === "addAgent" ? d.submitter : d.agent];
    if (others.some((o) => o.toLowerCase() === a.address.toLowerCase())) {
      return "This wallet already has another role. Each role needs its own wallet.";
    }
    if (a.kind === "addAgent" && a.on.length === 0) return "This wallet is already an agent.";
  }
  if (a.kind === "removeAgent" && a.on.length === 0) {
    return "This wallet is not an agent on any contract.";
  }
  return undefined;
}
