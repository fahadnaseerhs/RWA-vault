/** Screen S7, Deploy (T5.4), clicked through on a wallet and a chain in memory. */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DeployHelper, DeploymentFile } from "../deploy/helper-client.js";
import { deployer } from "../deploy/chain.js";
import { browserStore } from "../deploy/progress.js";
import { DeployPage } from "../ui/DeployPage.js";
import { FakeChain } from "./fake-chain.js";

const people = [1, 2, 3, 4, 5, 6, 7].map((n) => privateKeyToAccount(toHex(n, { size: 32 })));
const [agent, submitter, , owner1, owner2] = people as [
  (typeof people)[0],
  ...(typeof people)[0][],
];
const LABELS = ["Agent", "Submitter", "KYC officer", "Owner 1", "Owner 2", "Owner 3", "Investor"];

// A whole deployment is some thirty clicks.
vi.setConfig({ testTimeout: 30_000 });

let chain: FakeChain;
let saved: DeploymentFile[];
let problem: string | undefined;
let wiringOk = true;
const onChain = vi.fn();

const helper: DeployHelper = {
  status: async () => ({ commit: "abc", clean: true, code: "0x", lots: { 421614: ["used-lot"] } }),
  publicProblem: async () => problem,
  save: async (f) => {
    saved.push(f);
    return `contracts/deployments/${f.chainId}.json`;
  },
};

const show = () =>
  render(
    <DeployPage
      provider={chain.provider}
      helper={helper}
      onChain={onChain}
      verify={async () => [{ id: "token.paused", text: "The token is open", ok: wiringOk }]}
    />,
  );
const sends = () => chain.asked.filter((m) => m === "eth_sendTransaction").length;
const press = async (name: string | RegExp) => {
  const b = await screen.findByRole("button", { name });
  await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(b);
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function open() {
  await press("Browser wallet");
  await screen.findByLabelText("Agent");
}
async function plan() {
  await open();
  LABELS.forEach((l, i) => type(l, people[i]!.address));
  await press("Check wallets and network");
  await press("Start with this plan");
  await screen.findByRole("heading", { name: "Create the owner wallet" });
}
/** Presses a step's button and then the confirm button of its preview. */
async function step(button: string, confirm: string) {
  await press(button);
  await press(confirm);
}
async function reload() {
  cleanup();
  show();
  await press("Browser wallet");
}

beforeEach(() => {
  chain = new FakeChain([agent]);
  localStorage.clear();
  onChain.mockClear();
  saved = [];
  problem = undefined;
  wiringOk = true;
});
afterEach(cleanup);

it("goes from the check to the saved file in thirteen transactions and two signatures", async () => {
  show();
  await plan();
  expect(onChain).toHaveBeenLastCalledWith(31337);
  await step("Create the owner wallet", "Create it now");
  await step("Create the nine contracts", "Create them now");
  await step("Create the KYC issuer", "Create it now");

  await screen.findByRole("heading", { name: "Two owners sign the setup" });
  expect(
    within(screen.getByRole("list", { name: "Setup calls" })).getAllByRole("listitem"),
  ).toHaveLength(10);
  expect(sends()).toBe(11);
  chain.choose(owner1!);
  await step("Sign as Owner 1", "Sign now");
  await screen.findByText(/1 of 2/);
  chain.choose(owner2!);
  await step("Sign as Owner 2", "Sign now");
  await screen.findByRole("heading", { name: "Send the signed setup" });
  expect(sends()).toBe(11);
  chain.choose(agent);
  await step("Send the setup", "Send it now");
  await step("Open the token", "Open it now");

  await screen.findByText("The token is open");
  expect(sends()).toBe(13);
  await press("Save the addresses");
  await screen.findByText(/contracts\/deployments\/31337\.json/);
  expect(saved).toHaveLength(1);
  // The first block of the nine contracts, after the owner wallet in block 1.
  expect(saved[0]).toMatchObject({ chainId: 31337, deployBlock: 2, agent: agent.address });
});

it("AC-T5.4-2: refuses another network before the wallet opens", async () => {
  chain.chainId = 42161;
  show();
  await press("Browser wallet");
  await screen.findByText(/only to the practice copy/);
  expect(chain.asked).toEqual(["eth_chainId"]);
  expect(screen.queryByLabelText("Agent")).toBeNull();
});

it("AC-T5.4-6: two roles with one address cannot start", async () => {
  show();
  await open();
  LABELS.forEach((l, i) => type(l, people[i]!.address));
  type("Submitter", agent.address);
  await press("Check wallets and network");
  await screen.findByText(/Agent and Submitter are the same address/);
  expect(screen.queryByRole("button", { name: "Start with this plan" })).toBeNull();
});

it("stops when the Agent cannot pay, and only warns about the Submitter", async () => {
  chain.poor = [submitter!.address];
  show();
  await open();
  LABELS.forEach((l, i) => type(l, people[i]!.address));
  await press("Check wallets and network");
  await screen.findByRole("button", { name: "Start with this plan" });
  chain.poor = [agent.address];
  type("Token symbol", "NEW"); // a change asks for a new check
  expect(screen.queryByRole("button", { name: "Start with this plan" })).toBeNull();
  await press("Check wallets and network");
  await screen.findByText(/enough test ETH/);
  expect(screen.queryByRole("button", { name: "Start with this plan" })).toBeNull();
});

it("AC-T5.4-3: a reopened page continues where it was", async () => {
  show();
  await plan();
  await step("Create the owner wallet", "Create it now");
  await screen.findByRole("heading", { name: "Create the nine contracts" });
  await reload();
  await screen.findByRole("heading", { name: "Create the nine contracts" });
  expect(sends()).toBe(1);
});

it("AC-T5.4-8: a refusal in the wallet leaves the step open, part way too", async () => {
  show();
  await plan();
  chain.next = "refuse";
  await step("Create the owner wallet", "Create it now");
  await screen.findByText("You refused this in the wallet. Nothing was sent.");
  chain.next = "send";
  await step("Create the owner wallet", "Create it now");
  await screen.findByRole("heading", { name: "Create the nine contracts" });
  expect(screen.queryByText(/You refused this/)).toBeNull();
});

it("warns about a request the wallet never answered", async () => {
  show();
  await plan();
  chain.next = "refuse";
  const p = browserStore(31337).load()!;
  browserStore(31337).save({
    ...p,
    asked: { step: "safe", nonce: 0, block: 0, dataHash: "0x" },
  });
  await reload();
  await screen.findByText(/never answered/);
});

it("DBG-26: does not promise that nothing was sent when the wallet lost its network", async () => {
  show();
  await plan();
  chain.next = "lose the answer"; // it did send
  await step("Create the owner wallet", "Create it now");
  await screen.findByText(/first looks up what happened/);
  expect(document.body.textContent).not.toMatch(/Nothing was sent|page was closed/);
  chain.next = "send";
  await step("Create the owner wallet", "Create it now");
  await screen.findByRole("heading", { name: "Create the nine contracts" });
  expect(sends()).toBe(1);
});

it("DBG-26: never repeats the wallet's own text, which can hold the RPC address", async () => {
  vi.spyOn(chain.provider, "request").mockRejectedValueOnce(
    Object.assign(new Error("Failed to fetch https://rpc.example/v3/KEY"), { code: -32603 }),
  );
  show();
  await press("Browser wallet");
  await screen.findByText(/did not answer/);
  expect(document.body.textContent).not.toContain("KEY");
});

it("DBG-28: a tab that fell behind shows what another tab did", async () => {
  show();
  await plan();
  await deployer(chain.provider, 31337, browserStore(31337), helper).send("safe");
  await step("Create the owner wallet", "Create it now");
  await screen.findByRole("heading", { name: "Create the nine contracts" });
  expect(sends()).toBe(1);
});

it("DBG-29: an open page sends nothing to a practice chain that was started again", async () => {
  show();
  await plan();
  await step("Create the owner wallet", "Create it now");
  await screen.findByRole("heading", { name: "Create the nine contracts" });
  chain.sent = [];
  await step("Create the nine contracts", "Create them now");
  await screen.findByText(/forgets everything/);
  expect(sends()).toBe(1);
  await screen.findByRole("button", { name: "Start a new deployment" });
});

it("DBG-30: starting again keeps the names that were typed", async () => {
  show();
  await open();
  LABELS.forEach((l, i) => type(l, people[i]!.address));
  type("Lot", "gold-lot-007");
  type("Token name", "Other");
  type("Token symbol", "OTH");
  await press("Check wallets and network");
  await press("Start with this plan");
  await press("Change the plan");
  const value = async (l: string) => ((await screen.findByLabelText(l)) as HTMLInputElement).value;
  expect(await value("Lot")).toBe("gold-lot-007");
  expect(await value("Token name")).toBe("Other");
  expect(await value("Token symbol")).toBe("OTH");
});

it("DBG-31: once it is sent, waits for the network and not for the wallet", async () => {
  show();
  await plan();
  chain.slow = true;
  await step("Create the owner wallet", "Create it now");
  await screen.findByText(/was sent and waits for the network/);
  expect(screen.queryByText(/waiting for your answer/)).toBeNull();
});

it("rule 5: names the wallet to choose, and keeps the button shut", async () => {
  show();
  await plan();
  chain.choose(submitter!);
  await screen.findByText(/Choose the Agent in the wallet/);
  const b = screen.getByRole("button", { name: "Create the owner wallet" }) as HTMLButtonElement;
  expect(b.disabled).toBe(true);
  expect(sends()).toBe(0);
});

it("starts over when the wallet moves to another network", async () => {
  show();
  await plan();
  chain.move(1);
  await screen.findByText(/another network/);
  expect(screen.queryByRole("button", { name: "Create the owner wallet" })).toBeNull();
  expect(onChain).toHaveBeenLastCalledWith(undefined);
});

it("says so when the practice chain was started again, and keeps the seven wallets", async () => {
  show();
  await plan();
  await step("Create the owner wallet", "Create it now");
  await screen.findByRole("heading", { name: "Create the nine contracts" });
  chain.sent = [];
  await reload();
  await screen.findByText(/forgets everything/);
  await press("Start a new deployment");
  expect(((await screen.findByLabelText("Agent")) as HTMLInputElement).value).toBe(agent.address);
  expect(browserStore(31337).load()).toBeUndefined();
});

it("does not save when a check fails", async () => {
  wiringOk = false;
  show();
  await plan();
  await step("Create the owner wallet", "Create it now");
  await step("Create the nine contracts", "Create them now");
  await step("Create the KYC issuer", "Create it now");
  for (const [o, n] of [
    [owner1!, 1],
    [owner2!, 2],
  ] as const) {
    await screen.findByText(new RegExp(`${n - 1} of 2`));
    chain.choose(o);
    await step(`Sign as Owner ${n}`, "Sign now");
  }
  await screen.findByRole("heading", { name: "Send the signed setup" });
  chain.choose(agent);
  await step("Send the setup", "Send it now");
  await step("Open the token", "Open it now");
  await screen.findByText(/A check failed/);
  expect(screen.queryByRole("button", { name: "Save the addresses" })).toBeNull();
});

it.each([31337, 421614])("offers Zaiver for gold-lot-002 on network %s", async (chainId) => {
  chain.chainId = chainId;
  show();
  await open();
  const value = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
  expect([value("Lot"), value("Token name"), value("Token symbol")]).toEqual([
    "gold-lot-002",
    "Zaiver",
    "ZAIVER",
  ]);
  expect(document.body.textContent).not.toMatch(/trial/i);
});

it("AC-T5.4-7: never asks for a key", async () => {
  show();
  await open();
  expect(document.querySelector("input[type=password]")).toBeNull();
  expect(document.body.textContent).not.toMatch(/private key|test key/i);
});

it("rule 3: on the public network the first step waits for its name", async () => {
  chain.chainId = 421614;
  show();
  await plan();
  const b = () =>
    screen.getByRole("button", { name: "Create the owner wallet" }) as HTMLButtonElement;
  expect(b().disabled).toBe(true);
  type("Type the network's name: Arbitrum Sepolia", "arbitrum one");
  expect(b().disabled).toBe(true);
  type("Type the network's name: Arbitrum Sepolia", "Arbitrum Sepolia");
  expect(b().disabled).toBe(false);
  fireEvent.click(b());
  expect(within(screen.getByRole("dialog")).getByText(/This is a public network/)).toBeTruthy();
});

it("rules 6 and 9: the public network refuses uncommitted contracts and a used lot", async () => {
  chain.chainId = 421614;
  problem = "The contracts have changes that are not committed.";
  show();
  await open();
  LABELS.forEach((l, i) => type(l, people[i]!.address));
  await press("Check wallets and network");
  await screen.findByText(/not committed/);
  expect(screen.queryByRole("button", { name: "Start with this plan" })).toBeNull();
  problem = undefined;
  type("Lot", "used-lot");
  type("Token name", "Real name");
  await press("Check wallets and network");
  await screen.findByText(/already used/);
});
