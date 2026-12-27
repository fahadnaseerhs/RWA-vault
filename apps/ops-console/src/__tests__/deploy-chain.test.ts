/** T5.4: sending each step once, whatever happens to the page or the wallet in between. */
import { privateKeyToAccount } from "viem/accounts";
import { toHex } from "viem";
import { beforeEach, describe, expect, it } from "vitest";
import { RecordGone, deployer, readChain, type Deployer } from "../deploy/chain.js";
import type { DeployHelper } from "../deploy/helper-client.js";
import { DEFAULT_NAMES, TX_STEPS, makePlan } from "../deploy/plan.js";
import { browserStore, nextStep, type Store } from "../deploy/progress.js";
import { FakeChain } from "./fake-chain.js";

const key = (n: number) => privateKeyToAccount(toHex(n, { size: 32 }));
const [agent, submitter, kyc, owner1, owner2, owner3, investor] = [1, 2, 3, 4, 5, 6, 7].map(
  key,
) as [ReturnType<typeof key>, ...ReturnType<typeof key>[]];

const helper = (problem?: string): DeployHelper => ({
  status: async () => undefined,
  publicProblem: async () => problem,
  save: async () => "",
});

let chain: FakeChain;
let store: Store;
let d: Deployer;

function open(problem?: string) {
  store = browserStore(chain.chainId); // reads localStorage, as a reopened page does
  d = deployer(chain.provider, chain.chainId, store, helper(problem));
}

function start(chainId = 31337, problem?: string) {
  chain = new FakeChain([agent]);
  chain.chainId = chainId;
  localStorage.clear();
  open(problem);
  const form = {
    agent: agent.address,
    submitter: submitter!.address,
    kyc: kyc!.address,
    owner1: owner1!.address,
    owner2: owner2!.address,
    owner3: owner3!.address,
    investor: investor!.address,
    ...DEFAULT_NAMES,
  };
  store.save({ plan: makePlan(form, chainId, 1n), done: {}, signatures: [] });
}

const progress = () => store.load()!;
const sends = () => chain.asked.filter((m) => m === "eth_sendTransaction").length;

async function sign(owner = owner1!) {
  chain.front = owner;
  await d.signBatch();
  chain.front = agent;
}

async function run(until?: string) {
  for (const s of TX_STEPS) {
    if (s === until) return;
    if (s === "ownerBatch") {
      await sign(owner1);
      await sign(owner2);
    }
    await d.send(s);
  }
}

beforeEach(() => start());

describe("AC-T5.4-2: other networks", () => {
  it("are refused from the network number alone, before the wallet opens", async () => {
    for (const other of [42161, 1, 11155111]) {
      chain.chainId = other;
      chain.asked = [];
      await expect(readChain(chain.provider)).rejects.toThrow(/Nothing was sent/);
      expect(chain.asked).toEqual(["eth_chainId"]);
    }
  });

  it("are refused when the wallet moves there in the middle", async () => {
    await d.send("safe");
    for (const other of [42161, 421614]) {
      chain.chainId = other;
      await expect(d.send("claimTopicsRegistry")).rejects.toThrow(/Nothing was sent/);
    }
    expect(sends()).toBe(1);
  });
});

describe("AC-T5.4-3: closing and reopening", () => {
  it("after every step continues without sending one twice", async () => {
    for (const s of TX_STEPS) {
      if (s === "ownerBatch") {
        await sign(owner1);
        open();
        await sign(owner2);
      }
      open();
      await d.resume();
      expect(nextStep(progress())).toBe(s);
      await d.send(s);
      await d.send(s); // a second press
    }
    expect(nextStep(progress())).toBeUndefined();
    expect(sends()).toBe(13);
    expect(new Set(chain.sent.map((t) => t.input)).size).toBe(13);
  });

  it("finds a transaction whose answer never reached the page, for every step", async () => {
    for (const s of TX_STEPS) {
      if (s === "ownerBatch") {
        await sign(owner1);
        await sign(owner2);
      }
      chain.next = "lose the answer";
      await expect(d.send(s)).rejects.toThrow();
      chain.next = "send";
      expect(progress().asked?.step).toBe(s);
      if (s === "ownerBatch") chain.safeNonce = 1n; // it did run
      // Other transactions of the same account may follow it.
      chain.mine(agent.address, submitter!.address, "0x");
      open();
      expect(await d.resume()).toBe(false);
      expect(progress().asked).toBeUndefined();
      expect(progress().done[s]?.hash, s).toBeTruthy();
    }
    expect(sends()).toBe(13);
  });

  it("asks again when the transaction never happened", async () => {
    chain.next = "lose the answer";
    await expect(d.send("safe")).rejects.toThrow();
    chain.sent = [];
    chain.mine(agent.address, submitter!.address, "0x"); // the nonce went to something else
    chain.next = "send";
    open();
    expect(await d.resume()).toBe(true); // the page warns about it
    expect(progress().asked).toBeUndefined();
    await d.send("safe");
    expect(progress().done.safe?.address).toBeTruthy();
  });

  it("says so when a practice chain was started again, and sends nothing", async () => {
    await run("kycIssuer");
    const before = sends();
    chain.sent = [];
    open();
    await expect(d.resume()).rejects.toThrow(RecordGone);
    expect(sends()).toBe(before);
  });
});

describe("AC-T5.4-4: the owners' signatures", () => {
  it("none or one sends nothing, two do", async () => {
    await run("ownerBatch");
    await expect(d.send("ownerBatch")).rejects.toThrow(/Two owners must sign/);
    await sign(owner3);
    await sign(owner3); // the same owner again is still one
    expect(progress().signatures).toHaveLength(1);
    await expect(d.send("ownerBatch")).rejects.toThrow(/Two owners must sign/);
    expect(sends()).toBe(11);
    await sign(owner1);
    await d.send("ownerBatch");
    expect(progress().done.ownerBatch).toBeTruthy();
  });

  it("a stranger is not even asked", async () => {
    await run("ownerBatch");
    for (const who of [agent, kyc!]) {
      await expect(sign(who)).rejects.toThrow(/one of the three Owners/);
    }
    expect(chain.asked).not.toContain("eth_signTypedData_v4");
    expect(progress().signatures).toEqual([]);
  });

  it("a signature kept from before does not count when the owner wallet moved on", async () => {
    await run("ownerBatch");
    await sign(owner1);
    await sign(owner2);
    chain.safeNonce = 1n;
    await expect(d.send("ownerBatch")).rejects.toThrow(/Two owners must sign/);
  });
});

describe("AC-T5.4-8: a refusal in the wallet", () => {
  it("leaves the step open, with a plain message", async () => {
    chain.next = "refuse";
    await expect(d.send("safe")).rejects.toThrow(
      "You refused this in the wallet. Nothing was sent.",
    );
    expect(progress()).toMatchObject({ done: {} });
    expect(progress().asked).toBeUndefined();
    chain.next = "send";
    await d.send("safe");
    expect(progress().done.safe).toBeTruthy();
  });

  it("also for a signature", async () => {
    await run("ownerBatch");
    chain.next = "refuse";
    await expect(sign()).rejects.toThrow(/You refused this/);
    expect(progress().signatures).toEqual([]);
  });
});

it("rule 5: the wrong account is told which one to choose, and sends nothing", async () => {
  chain.front = kyc!;
  await expect(d.send("safe")).rejects.toThrow(/Choose the Agent/);
  expect(sends()).toBe(0);
});

it("rule 6: a public deployment is refused while the contracts are not committed", async () => {
  start(421614, "The contracts have changes that are not committed.");
  await expect(d.send("safe")).rejects.toThrow(/not committed.*Nothing was sent/);
  expect(sends()).toBe(0);
  start(31337, "The contracts have changes that are not committed.");
  await d.send("safe"); // practice may
  expect(sends()).toBe(1);
});
