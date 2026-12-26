/** T5.3a §2, screen S2: what changes for the submitter on Arbitrum Sepolia (421614). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  PRACTICE_KEY_SENTENCE,
  assetIdOf,
  metadataHash,
  type FixtureAttestation,
} from "@rwa-vault/types";
import { keccak256, toHex, type EIP1193Provider, type Hex } from "viem";
import { GOLD_LOT_001 } from "../../../../packages/types/src/__tests__/fixtures.js";
import { connect, type OnboardingChain } from "../onboarding/chain.js";
import { checkCustodianKey } from "../onboarding/custodian.js";
import type { Deployment } from "../onboarding/deployments.js";
import { AssetState, ZERO_HASH, type AssetSnapshot } from "../onboarding/logic.js";
import { AdmitStep } from "../ui/AdmitStep.js";
import { AssetStep } from "../ui/AssetStep.js";

afterEach(cleanup);

const NOW = 1_800_000_000n;
const TOKEN = "0x05Aa229Aec102f78CE0E852A812a388F076Aa555" as const;
const AGENT = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as const;
const SUBMITTER = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65" as const;
const TX = `0x${"cd".repeat(32)}` as Hex;
const DEPLOYMENT = {
  chainId: 421614,
  owner: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  agent: AGENT,
  submitter: SUBMITTER,
  token: TOKEN,
  assetRegistry: "0xbCF26943C0197d2eE0E5D05c716Be60cc2761508",
  attestationSource: "0x59F2f1fCfE2474fD5F0b9BA1E73ca90b143Eb8d0",
} as Partial<Deployment> as Deployment;
const INPUT = {
  ...GOLD_LOT_001,
  assetId: "gold-lot-002",
  token: TOKEN,
  valuationBasis: { ...GOLD_LOT_001.valuationBasis, source: "SIMULATED CUSTODIAN - QORA demo" },
};
const show = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe("AC-T5.3a-4: the practice key", () => {
  const pub = new Uint8Array([1, 2, 3]);
  const cfg = { custodianKeyHash: keccak256(toHex(pub)), note: "DEVNET FIXTURE custodian key" };
  it("is refused on a public network, with the way to fix it", () => {
    expect(() => checkCustodianKey(pub, cfg, 421614)).toThrow(PRACTICE_KEY_SENTENCE);
    expect(PRACTICE_KEY_SENTENCE).toMatch(/new custodian key/);
    expect(checkCustodianKey(pub, cfg, 31337)).toBe(pub);
    expect(checkCustodianKey(pub, { ...cfg, note: "simulated custodian" }, 421614)).toBe(pub);
  });
});

describe("AC-T5.3a-5: the price source", () => {
  const step = (source: string) => {
    const chain = { chainId: 421614, deployment: DEPLOYMENT, isVerified: async () => true };
    show(<AssetStep chain={chain as unknown as OnboardingChain} onNext={() => {}} />);
    fireEvent.change(screen.getByLabelText("Onboarding input"), {
      target: {
        value: JSON.stringify({
          ...INPUT,
          valuationBasis: { ...INPUT.valuationBasis, source },
        }),
      },
    });
    return screen.getByRole("button", { name: "Next" }) as HTMLButtonElement;
  };
  it.each([
    ["FIXTURE - synthetic", /only allowed on the practice chain/],
    ["LBMA PM fix", /must say "simulated custodian"/],
  ])("%s is refused", async (source, text) => {
    const next = step(source);
    await screen.findByText(text);
    await screen.findByText(/is KYC-verified/);
    expect(next.disabled).toBe(true);
  });
  it("a simulated source goes on", async () => {
    const next = step(INPUT.valuationBasis.source);
    await waitFor(() => expect(next.disabled).toBe(false));
  });
});

function admit(valuationTs: number, now: () => bigint) {
  const snapshot = async (): Promise<AssetSnapshot> => ({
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
    metadataHash: metadataHash(INPUT),
    now: now(),
  });
  const chain = {
    chainId: 421614,
    deployment: DEPLOYMENT,
    signer: SUBMITTER,
    snapshot,
    submitAttestation: async () => TX,
  } as unknown as OnboardingChain;
  const att = {
    chainId: 421614,
    assetRef: INPUT.assetId,
    reserve: INPUT.intendedSupply,
    seq: 1,
    valuationTs,
  } as FixtureAttestation;
  show(
    <AdmitStep
      chain={chain}
      input={INPUT}
      verified={{ ok: true, att, envelopeHash: ZERO_HASH }}
      onNext={() => {}}
    />,
  );
}
const submit = () =>
  screen.getByRole("button", { name: "Submit attestation" }) as HTMLButtonElement;

describe("submitting", () => {
  it("waits for a block that is not older than the slip, then opens by itself", async () => {
    let now = NOW;
    admit(Number(NOW) + 20, () => now);
    await screen.findByText(/Waiting for the next block/);
    expect(submit().disabled).toBe(true);
    now = NOW + 30n;
    await waitFor(() => expect(submit().disabled).toBe(false), { timeout: 6000 });
    expect(screen.queryByText(/Waiting for the next block/)).toBeNull();
  }, 10_000);

  it("warns that the network is public, then links the transaction", async () => {
    admit(Number(NOW) - 60, () => NOW);
    await waitFor(() => expect(submit().disabled).toBe(false));
    fireEvent.click(submit());
    expect(within(screen.getByRole("dialog")).getByText(/public network/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Submit now" }));
    const link = await screen.findByRole("link", { name: "Open transaction in the explorer" });
    expect(link.getAttribute("href")).toBe(`https://sepolia.arbiscan.io/tx/${TX}`);
  });
});

describe("the wallet", () => {
  const wallet = (over: Record<string, () => unknown>) => {
    const asked: string[] = [];
    const provider = {
      async request({ method }: { method: string }) {
        asked.push(method);
        if (over[method]) return over[method]();
        if (method === "eth_requestAccounts") return [SUBMITTER];
        if (method === "eth_chainId") return "0x66eee";
        if (method === "eth_call") return "0x";
        return null;
      },
    } as unknown as EIP1193Provider;
    return { provider, asked };
  };
  const att = { assetId: ZERO_HASH, reserve: 1n, seq: 1n, valuationTs: 1n };

  it("sends nothing after it was moved to another network", async () => {
    let id = "0x66eee";
    const { provider, asked } = wallet({ eth_chainId: () => id });
    const chain = await connect({ kind: "injected", provider }, () => DEPLOYMENT);
    id = "0x1";
    await expect(chain.submitAttestation(att, ZERO_HASH)).rejects.toThrow(/another network/);
    expect(asked).not.toContain("eth_sendTransaction");
  });

  it("says so when the person refuses in the wallet", async () => {
    const { provider } = wallet({
      eth_sendTransaction: () => {
        throw Object.assign(new Error("User rejected the request."), { code: 4001 });
      },
    });
    const chain = await connect({ kind: "injected", provider }, () => DEPLOYMENT);
    await expect(chain.submitAttestation(att, ZERO_HASH)).rejects.toThrow(
      "You refused this in the wallet. Nothing was sent.",
    );
  });
});
