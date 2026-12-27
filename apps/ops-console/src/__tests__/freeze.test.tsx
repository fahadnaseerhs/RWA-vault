/** Screen S3, freeze: agent only, LIVE only, a written reason, and a preview (AC-T6.4-4, -7). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { assetIdOf } from "@rwa-vault/types";
import type { OnboardingChain } from "../onboarding/chain.js";
import { AssetState, ZERO_HASH, type AssetSnapshot } from "../onboarding/logic.js";
import { FreezePage } from "../ui/FreezePage.js";

afterEach(cleanup);

const AGENT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as const;
const SUBMITTER = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65" as const;
const button = () => screen.getByRole("button", { name: "Freeze this lot" }) as HTMLButtonElement;

function show(signer: typeof AGENT | typeof SUBMITTER, state: AssetSnapshot["state"]) {
  let now = state;
  const freeze = vi.fn(async () => {
    now = AssetState.FROZEN;
    return ZERO_HASH;
  });
  const chain = {
    chainId: 31337,
    deployment: { agent: AGENT, submitter: SUBMITTER, assetRef: "gold-lot-002" },
    signer,
    snapshot: async () => ({ state: now, totalSupply: 5n * 10n ** 18n, reserve: 10n ** 19n }),
    freeze,
  } as unknown as OnboardingChain;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FreezePage chain={chain} />
    </QueryClientProvider>,
  );
  return freeze;
}

const reason = (value: string) =>
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value } });

it("freezes a LIVE lot after a reason and a preview", async () => {
  const freeze = show(AGENT, AssetState.LIVE);
  await screen.findByText("LIVE");
  expect(button().disabled).toBe(true);
  reason("   ");
  expect(button().disabled).toBe(true);
  reason("Vault inspection");
  fireEvent.click(button());
  const preview = within(screen.getByRole("dialog"));
  expect(preview.getByText("Vault inspection")).toBeTruthy();
  expect(preview.getByText(/Holders can still send/)).toBeTruthy();
  fireEvent.click(preview.getByRole("button", { name: "Go back" }));
  expect(freeze).not.toHaveBeenCalled();

  fireEvent.click(button());
  fireEvent.click(screen.getByRole("button", { name: "Freeze it now" }));
  await waitFor(() =>
    expect(freeze).toHaveBeenCalledWith(
      assetIdOf("gold-lot-002"),
      "Vault inspection",
      expect.any(Function),
    ),
  );
  await screen.findByText("FROZEN");
  await screen.findByText(/Only the owners can make it LIVE again/);
  expect(button().disabled).toBe(true);
});

it("names the agent when the submitter is connected", async () => {
  show(SUBMITTER, AssetState.LIVE);
  await screen.findByText(/Only the agent can freeze/);
  reason("x");
  expect(button().disabled).toBe(true);
});

it("does not offer to freeze a lot that is not LIVE", async () => {
  show(AGENT, AssetState.PENDING);
  await screen.findByText("PENDING");
  reason("x");
  expect(button().disabled).toBe(true);
});
