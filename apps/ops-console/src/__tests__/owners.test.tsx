/** Screen S5, the owners (T6.4, AC-T6.4-4, 5 and 7), on a wallet and a chain in memory. */
import {
  assetIdOf,
  assetRegistryAbi,
  custodianAttestationSourceAbi,
  identityRegistryAbi,
  tokenAbi,
} from "@rwa-vault/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  decodeFunctionData,
  encodeErrorResult,
  encodeFunctionResult,
  getAddress,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { batchData, batchTypedData, safeAbi } from "../deploy/safe.js";
import type { Deployment } from "../onboarding/deployments.js";
import { actionCalls, actionProblem, type OwnerAction } from "../owners/action.js";
import { connectOwners } from "../owners/chain.js";
import { ownerLink, parseOwnerLink, type OwnerRequest } from "../owners/request.js";
import { App } from "../ui/App.js";
import { OwnersPage } from "../ui/OwnersPage.js";
import { FakeChain, SAFE } from "./fake-chain.js";

const people = [11, 12, 13, 14, 15, 16].map((n) => privateKeyToAccount(toHex(n, { size: 32 })));
const [one, two, three, agent, submitter, stranger] = people as [
  (typeof people)[0],
  ...(typeof people)[0][],
] as (typeof people)[0][] & { length: 6 };
const at = (n: number) => getAddress(toHex(n, { size: 20 }));
const D: Deployment = {
  chainId: 31337,
  owner: SAFE,
  agent: agent!.address,
  submitter: submitter!.address,
  identityRegistry: at(1001),
  assetRegistry: at(1002),
  attestationSource: at(1003),
  token: at(1004),
  kycIssuer: at(1005),
  valuationWindow: 86400,
  assetRef: "gold-lot-002",
};
const BIND: OwnerAction = { kind: "bind", lot: "gold-lot-002" };
const abis = { [D.assetRegistry]: assetRegistryAbi, [D.token]: tokenAbi } as const;

let chain: FakeChain;
/** The owner call the chain refuses, and how. */
let refusal: Hex | undefined;
let agents: Address[];

beforeEach(() => {
  window.location.hash = "";
  chain = new FakeChain([one!]);
  chain.owners = [one!.address, two!.address, three!.address];
  refusal = undefined;
  agents = [D.agent];
  chain.read = (to, data) => {
    if (data.startsWith("0x1ffbb064")) {
      const [who] = decodeFunctionData({ abi: tokenAbi, data }).args as [Address];
      return encodeFunctionResult({
        abi: tokenAbi,
        functionName: "isAgent",
        result: agents.includes(who),
      });
    }
    if (refusal) throw Object.assign(new Error("execution reverted"), { code: 3, data: refusal });
    return "0x";
  };
});
afterEach(cleanup);

const connect = (provider = chain.provider, d: Deployment | undefined = D) =>
  connectOwners({ kind: "injected", provider }, () => d && { ...d, chainId: chain.chainId });
const sends = () => chain.asked.filter((m) => m === "eth_sendTransaction").length;
const signs = () => chain.asked.filter((m) => m === "eth_signTypedData_v4").length;

describe("the calls of each action", () => {
  const names = (a: OwnerAction) =>
    actionCalls(a, D).map((c) => {
      const abi =
        c.to === D.attestationSource
          ? custodianAttestationSourceAbi
          : c.to === D.identityRegistry
            ? identityRegistryAbi
            : (abis[c.to as keyof typeof abis] ?? assetRegistryAbi);
      const { functionName, args } = decodeFunctionData({ abi, data: c.data });
      return [functionName, c.to, ...(args ?? [])];
    });
  const id = assetIdOf("gold-lot-002");
  const who = stranger!.address;

  it("are the owner calls of T5.2 and nothing else", () => {
    expect(names(BIND)).toEqual([["setTokenFor", D.assetRegistry, id, D.token]]);
    expect(names({ kind: "unfreeze", lot: "gold-lot-002" })).toEqual([
      ["unfreeze", D.assetRegistry, id],
    ]);
    expect(names({ kind: "window", hours: 12 })).toEqual([
      ["setValuationWindow", D.assetRegistry, 43200n],
    ]);
    expect(names({ kind: "source", address: who })).toEqual([
      ["setAttestationSource", D.assetRegistry, who],
    ]);
    expect(names({ kind: "addSubmitter", address: who })).toEqual([
      ["addSubmitter", D.attestationSource, who],
    ]);
    expect(names({ kind: "removeSubmitter", address: who })).toEqual([
      ["removeSubmitter", D.attestationSource, who],
    ]);
  });

  it("a stolen agent key is taken off all three contracts in one go", () => {
    const on = ["registry", "investors", "token"] as const;
    expect(names({ kind: "removeAgent", address: D.agent, on })).toEqual([
      ["removeAgent", D.assetRegistry, D.agent],
      ["removeAgent", D.identityRegistry, D.agent],
      ["removeAgent", D.token, D.agent],
    ]);
    expect(names({ kind: "addAgent", address: who, on: ["token"] })).toEqual([
      ["addAgent", D.token, who],
    ]);
  });

  it("one wallet never gets two roles", () => {
    const owners = chain.owners;
    const add = (address: Address) => actionProblem({ kind: "addSubmitter", address }, D, owners);
    expect(add(D.agent)).toMatch(/already has another role/);
    expect(add(one!.address)).toMatch(/already has another role/);
    expect(add(SAFE)).toMatch(/already has another role/);
    expect(add(who)).toBeUndefined();
    expect(
      actionProblem({ kind: "addAgent", address: D.submitter, on: ["token"] }, D, owners),
    ).toMatch(/already has another role/);
    expect(actionProblem({ kind: "removeAgent", address: D.agent, on: [] }, D, owners)).toMatch(
      /not an agent/,
    );
  });
});

describe("the link between owners", () => {
  const sig = `0x${"1b".repeat(65)}` as Hex;
  const actions: OwnerAction[] = [
    BIND,
    { kind: "window", hours: 24 },
    { kind: "source", address: at(7) },
    { kind: "removeAgent", address: at(8), on: ["registry", "token"] },
  ];
  it.each(actions)("carries %o there and back, after the #", (action) => {
    const r: OwnerRequest = { chainId: 421614, nonce: 3n, action, signatures: [sig] };
    const link = ownerLink("https://x.test/", r);
    expect(link.startsWith("https://x.test/#owners?")).toBe(true);
    expect(parseOwnerLink(link)).toEqual({ request: r });
  });
  it.each([
    "#owners?chain=1&nonce=0&do=transfer&lot=x",
    "#owners?chain=x&nonce=0&do=bind&lot=gold-lot-002",
    "#owners?chain=31337&nonce=-1&do=bind&lot=gold-lot-002",
    "#owners?chain=31337&nonce=0&do=bind&lot=Gold%20Lot",
    "#owners?chain=31337&nonce=0&do=window&hours=0",
    "#owners?chain=31337&nonce=0&do=window&hours=9999",
    "#owners?chain=31337&nonce=0&do=source&address=0x12",
    "#owners?chain=31337&nonce=0&do=addAgent&address=0x000000000000000000000000000000000000dEaD&on=safe",
    "#owners?chain=31337&nonce=0&do=bind&lot=gold-lot-002&sig=0x12",
  ])("refuses %s", (link) => {
    expect(parseOwnerLink(link)).toHaveProperty("problem");
  });
  it("is nothing without a question mark", () => {
    expect(parseOwnerLink("#owners")).toBeUndefined();
  });
});

describe("signing and carrying out", () => {
  const request = async (signers: typeof people, action = BIND): Promise<OwnerRequest> => {
    const nonce = chain.safeNonce;
    const typed = batchTypedData(chain.chainId, SAFE, batchData(actionCalls(action, D)), nonce);
    const signatures = await Promise.all(signers.map((s) => s.signTypedData(typed)));
    return { chainId: chain.chainId, nonce, action, signatures };
  };

  it("AC-T6.4-4: names the role a wrong wallet has, and asks it for nothing", async () => {
    for (const [who, said] of [
      [agent!, /one of the three owners.*agent/i],
      [submitter!, /one of the three owners.*submitter/i],
      [stranger!, /one of the three owners/i],
    ] as const) {
      chain.choose(who);
      await expect(connect()).rejects.toThrow(said);
    }
    expect(sends() + signs()).toBe(0);
  });

  it("refuses an owner that is not a 2-of-3 wallet", async () => {
    chain.threshold = 1n;
    await expect(connect()).rejects.toThrow(/2 of 3/);
  });

  it("AC-T6.4-5: one approval runs nothing, two run it", async () => {
    const c = await connect();
    await expect(c.carryOut(await request([one!]))).rejects.toThrow(/Two owners/);
    await expect(c.carryOut(await request([one!, one!]))).rejects.toThrow(/Two owners/);
    await expect(c.carryOut(await request([one!, stranger!]))).rejects.toThrow(/Two owners/);
    expect(sends()).toBe(0);

    await c.carryOut(await request([two!, one!]));
    expect(sends()).toBe(1);
    const sent = chain.sent.at(-1)!;
    expect(sent.to?.toLowerCase()).toBe(SAFE);
    const { args } = decodeFunctionData({ abi: safeAbi, data: sent.input });
    expect(args![2]).toBe(batchData(actionCalls(BIND, D)));
  });

  it("works the same on the public test network", async () => {
    chain.chainId = 421614;
    const c = await connect();
    const r = { chainId: 421614, nonce: 0n, action: BIND, signatures: [] as Hex[] };
    const signature = await c.sign(r);
    expect(await c.signers({ ...r, signatures: [signature] })).toEqual([one!.address]);
    await c.carryOut(await request([one!, three!]));
    expect(sends()).toBe(1);
  });

  it("a signature for another action or another turn does not count", async () => {
    const c = await connect();
    const r = await request([one!, two!]);
    expect(await c.signers({ ...r, action: { kind: "window", hours: 1 } })).toEqual([]);
    chain.safeNonce = 1n;
    await expect(c.carryOut(r)).rejects.toThrow(/already carried out, or another action/);
    await expect(c.sign(r)).rejects.toThrow(/already carried out, or another action/);
    expect(sends() + signs()).toBe(0);
  });

  it("says before signing when the chain would refuse the action", async () => {
    const c = await connect();
    refusal = encodeErrorResult({
      abi: assetRegistryAbi,
      errorName: "AssetNotFrozen",
      args: [assetIdOf("gold-lot-002")],
    });
    await expect(c.check({ kind: "unfreeze", lot: "gold-lot-002" })).rejects.toThrow(
      "This lot is not frozen.",
    );
    await expect(c.sign({ ...(await request([])), action: BIND })).rejects.toThrow();
    expect(signs()).toBe(0);
  });

  it("does nothing when the wallet moved to another network", async () => {
    const c = await connect();
    const r = await request([one!, two!]);
    chain.chainId = 421614;
    await expect(c.sign(r)).rejects.toThrow(/another network/);
    await expect(c.carryOut(r)).rejects.toThrow(/another network/);
    expect(sends() + signs()).toBe(0);
  });

  it("finds the contracts on which a wallet is an agent", async () => {
    const c = await connect();
    expect(await c.agentOn(D.agent)).toEqual(["registry", "investors", "token"]);
    expect(await c.agentOn(stranger!.address)).toEqual([]);
  });
});

describe("the page", () => {
  const press = async (name: string | RegExp) => {
    const b = await screen.findByRole("button", { name });
    await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(b);
  };
  let request: OwnerRequest | undefined;
  async function show() {
    const c = await connect();
    const client = new QueryClient();
    const page = () => (
      <QueryClientProvider client={client}>
        <OwnersPage
          chain={c}
          request={request}
          base="http://x.test/"
          onRequest={(r) => {
            request = r;
            view.rerender(page());
          }}
          onLeave={() => {}}
        />
      </QueryClientProvider>
    );
    const view = render(page());
  }
  beforeEach(() => (request = undefined));

  it("prepares an action, signs as one owner, and gives a link for the next", async () => {
    await show();
    fireEvent.click(screen.getByLabelText("Connect the token to its lot"));
    await press("Prepare this action");
    expect(
      await screen.findByRole("heading", { name: /Connect the token to gold-lot-002/ }),
    ).toBeTruthy();
    expect(await screen.findByText("0 of 2 signatures.")).toBeTruthy();

    await press("Sign as Owner 1");
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(signs()).toBe(0);
    await press("Sign as Owner 1");
    await press("Sign now");
    expect(await screen.findByText("1 of 2 signatures.")).toBeTruthy();
    expect(screen.getByText(/Send this link to another owner/)).toBeTruthy();
    expect(parseOwnerLink(ownerLink("", request!))).toEqual({ request });
    expect(screen.queryByRole("button", { name: "Carry it out" })).toBeNull();
    expect(sends()).toBe(0);
  });

  it("the second owner signs and carries it out after a preview", async () => {
    const c = await connect();
    const r: OwnerRequest = { chainId: 31337, nonce: 0n, action: BIND, signatures: [] };
    request = { ...r, signatures: [await c.sign(r)] };
    chain.choose(two!);
    await show();
    await press("Sign as Owner 2");
    await press("Sign now");
    await press("Carry it out");
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Go back" }));
    expect(sends()).toBe(0);
    await press("Carry it out");
    await press("Carry it out now");
    expect(await screen.findByRole("heading", { name: "The action is done" })).toBeTruthy();
    expect(sends()).toBe(1);
  });

  it("an old link says so and offers no button", async () => {
    chain.safeNonce = 4n;
    request = { chainId: 31337, nonce: 3n, action: BIND, signatures: [] };
    await show();
    expect(await screen.findByText(/already carried out, or another action/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Sign as|Carry/ })).toBeNull();
  });

  it("a link for another network is refused", async () => {
    request = { chainId: 421614, nonce: 0n, action: BIND, signatures: [] };
    await show();
    expect(await screen.findByText(/another network/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Sign as/ })).toBeNull();
  });

  it("removing an agent names the wallet and the contracts it is on", async () => {
    await show();
    fireEvent.click(screen.getByLabelText("Remove an agent"));
    fireEvent.change(screen.getByLabelText("Wallet address"), { target: { value: D.agent } });
    await press("Prepare this action");
    expect(await screen.findByText(/Lot registry/)).toBeTruthy();
    expect(request!.action).toEqual({
      kind: "removeAgent",
      address: D.agent,
      on: ["registry", "investors", "token"],
    });
  });

  it("has its own place in the console", () => {
    window.location.hash = "#owners";
    render(<App />);
    expect(screen.getByRole("heading", { name: "Owner actions" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /one of the three owners/i })).toBeTruthy();
  });
});
