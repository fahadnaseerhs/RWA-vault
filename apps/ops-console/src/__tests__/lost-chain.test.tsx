/** Debugger report §10, DBG-21, 22, 23 and 25: a chain that is lost, slow or not there. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HttpRequestError,
  WaitForTransactionReceiptTimeoutError,
  type Hex,
  type PublicClient,
} from "viem";
import type { FixtureAttestation } from "@rwa-vault/types";
import { GOLD_LOT_001 } from "../../../../packages/types/src/__tests__/fixtures.js";
import type { OnboardingChain } from "../onboarding/chain.js";
import { AssetState } from "../onboarding/logic.js";
import { failureSentence, sendChecked } from "../onboarding/send.js";
import { AdmitStep } from "../ui/AdmitStep.js";
import { Connect } from "../ui/Connect.js";
import { FreezePage } from "../ui/FreezePage.js";
import { MintStep } from "../ui/MintStep.js";

afterEach(cleanup);

const TX = `0x${"cd".repeat(32)}` as Hex;
const AGENT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as const;
const lost = () => new HttpRequestError({ url: "http://node.example/secret-key" });
const show = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {ui}
    </QueryClientProvider>,
  );

describe("DBG-21: a lost connection is not a refusal, and says whether anything was sent", () => {
  const said = async (pub: object, send: Parameters<typeof sendChecked>[2]) => {
    const e: unknown = await sendChecked(pub as PublicClient, 31337, send).then(
      () => undefined,
      (x: unknown) => x,
    );
    return failureSentence(e, 0n);
  };
  const getChainId = async () => 31337;

  it("before the wallet is asked: nothing was sent", async () => {
    const send = vi.fn();
    expect(await said({ getChainId: () => Promise.reject(lost()) }, send)).toMatch(
      /could not be reached\. Nothing was sent/,
    );
    expect(send).not.toHaveBeenCalled();
    expect(await said({ getChainId }, () => Promise.reject(lost()))).toMatch(/Nothing was sent/);
  });

  it("while sending: it may have been sent", async () => {
    const s = await said({ getChainId }, (asking) => {
      asking();
      return Promise.reject(lost());
    });
    expect(s).toMatch(/may have been sent/);
  });

  it("after sending: it was sent", async () => {
    const pub = {
      getChainId,
      waitForTransactionReceipt: () =>
        Promise.reject(new WaitForTransactionReceiptTimeoutError({ hash: TX })),
    };
    const s = await said(pub, async () => TX);
    expect(s).toMatch(/was sent, but/);
    expect(s).not.toMatch(/refused|secret|0x/);
  });
});

it("DBG-25: gives the transaction number before the receipt", async () => {
  const order: string[] = [];
  const pub = {
    getChainId: async () => 31337,
    waitForTransactionReceipt: async () => {
      order.push("receipt");
      return { status: "success" };
    },
  } as unknown as PublicClient;
  await sendChecked(
    pub,
    31337,
    async () => TX,
    (h) => order.push(h),
  );
  expect(order).toEqual([TX, "receipt"]);
});

it("DBG-25: the page shows it while the transaction waits", async () => {
  const chain = {
    chainId: 31337,
    deployment: { agent: AGENT, assetRef: "gold-lot-002" },
    signer: AGENT,
    snapshot: async () => ({ state: AssetState.LIVE, totalSupply: 0n, reserve: 1n }),
    freeze: (_: Hex, __: string, onSent: (h: Hex) => void) => {
      onSent(TX);
      return new Promise(() => {}); // never mined
    },
  } as unknown as OnboardingChain;
  show(<FreezePage chain={chain} />);
  await screen.findByText("LIVE");
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "x" } });
  fireEvent.click(screen.getByRole("button", { name: "Freeze this lot" }));
  fireEvent.click(screen.getByRole("button", { name: "Freeze it now" }));
  await screen.findByTitle(TX);
  await screen.findByText(/Waiting for the network/);
});

it("DBG-22: a wrong RPC address gives a sentence, without the address or library text", async () => {
  render(<Connect title="Connect" who="agent" onChoice={() => Promise.reject(lost())} />);
  fireEvent.change(screen.getByLabelText(/Anvil test key/), {
    target: { value: `0x${"11".repeat(32)}` },
  });
  fireEvent.click(screen.getByRole("button", { name: "Use the test key" }));
  const said = await screen.findByText(/No chain answered at this RPC URL/);
  expect(said.textContent).not.toMatch(/secret|http|Version/i);
});

it("DBG-23: Admit and Mint say when the chain is lost", async () => {
  const chain = {
    chainId: 31337,
    deployment: { agent: AGENT },
    signer: AGENT,
    snapshot: () => Promise.reject(lost()),
  } as unknown as OnboardingChain;
  const step = {
    chain,
    input: GOLD_LOT_001,
    verified: { att: {} as FixtureAttestation, envelopeHash: TX } as never,
  };
  show(<AdmitStep {...step} onNext={() => {}} />);
  await screen.findByText(/chain cannot be reached/);
  cleanup();
  show(<MintStep {...step} />);
  await screen.findByText(/chain cannot be reached/);
});
