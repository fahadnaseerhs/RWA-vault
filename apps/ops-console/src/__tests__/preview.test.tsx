/** AC-T6.4-7: submit, admit and mint show a preview first, and going back sends nothing. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { assetIdOf, type FixtureAttestation } from "@rwa-vault/types";
import { GOLD_LOT_001 } from "../../../../packages/types/src/__tests__/fixtures.js";
import type { OnboardingChain } from "../onboarding/chain.js";
import { AssetState, ZERO_HASH, type AssetSnapshot } from "../onboarding/logic.js";
import { AdmitStep } from "../ui/AdmitStep.js";
import { Wizard } from "../ui/App.js";
import { MintStep } from "../ui/MintStep.js";

afterEach(cleanup);

const NOW = 1_800_000_000n;
const TOKEN = "0x05Aa229Aec102f78CE0E852A812a388F076Aa555" as const;
const AGENT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as const;
const SUBMITTER = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65" as const;
const INPUT = { ...GOLD_LOT_001, assetId: "gold-lot-002", token: TOKEN };
const RESERVE = BigInt(INPUT.intendedSupply);
const verified = {
  ok: true as const,
  envelopeHash: ZERO_HASH,
  att: {
    chainId: 31337,
    assetRef: INPUT.assetId,
    reserve: RESERVE.toString(),
    seq: 1,
    valuationTs: Number(NOW) - 60,
  } as FixtureAttestation,
};

function setup(signer: typeof AGENT | typeof SUBMITTER, over: Partial<AssetSnapshot>) {
  const snapshot: AssetSnapshot = {
    state: AssetState.PENDING,
    tokenOf: TOKEN,
    assetOfToken: assetIdOf(INPUT.assetId),
    totalSupply: 0n,
    reserve: 0n,
    lastSeq: 0n,
    valuationTs: 0n,
    window: 86400n,
    sourceSeq: 0n,
    sourceReserve: 0n,
    sourceValuationTs: 0n,
    sourceEnvelopeHash: ZERO_HASH,
    metadataHash: ZERO_HASH,
    now: NOW,
    ...over,
  };
  const sent = {
    submitAttestation: vi.fn(async () => ZERO_HASH),
    admit: vi.fn(async () => ZERO_HASH),
    mint: vi.fn(async () => ZERO_HASH),
  };
  const chain = {
    chainId: 31337,
    deployment: { agent: AGENT, submitter: SUBMITTER, token: TOKEN, assetRegistry: TOKEN },
    signer,
    isVerified: async () => true,
    snapshot: async () => snapshot,
    ...sent,
  } as unknown as OnboardingChain;
  return { chain, sent };
}

const show = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

const recorded = {
  sourceSeq: 1n,
  sourceReserve: RESERVE,
  sourceValuationTs: NOW - 60n,
};
const live = {
  state: AssetState.LIVE,
  reserve: RESERVE,
  lastSeq: 1n,
  valuationTs: NOW - 60n,
};

it.each([
  ["submitAttestation", SUBMITTER, {}, "Submit attestation", "Submit now"],
  ["admit", AGENT, recorded, "Admit", "Admit now"],
  ["mint", AGENT, live, /^Mint/, "Create the tokens"],
] as const)("%s: preview, go back, then confirm", async (call, signer, over, name, confirm) => {
  const { chain, sent } = setup(signer, over);
  show(
    call === "mint" ? (
      <MintStep chain={chain} input={INPUT} verified={verified} />
    ) : (
      <AdmitStep chain={chain} input={INPUT} verified={verified} onNext={() => {}} />
    ),
  );
  fireEvent.click(await screen.findByRole("button", { name }));
  const preview = within(screen.getByRole("dialog"));
  expect(preview.getByText("gold-lot-002")).toBeTruthy();
  expect(preview.getAllByText(/^999\.9 g/).length).toBeGreaterThan(0);
  fireEvent.click(preview.getByRole("button", { name: "Go back" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent[call]).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name }));
  fireEvent.click(screen.getByRole("button", { name: confirm }));
  await waitFor(() => expect(sent[call]).toHaveBeenCalledTimes(1));
});

it("shows the four steps and who is connected", () => {
  show(<Wizard chain={setup(AGENT, {}).chain} />);
  const steps = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
  expect(steps.map((s) => s.textContent)).toEqual(["1Asset", "2Attestation", "3Admit", "4Mint"]);
  expect(steps[0]!.getAttribute("aria-current")).toBe("step");
  expect(screen.getByText(/Connected as the agent/)).toBeTruthy();
});
