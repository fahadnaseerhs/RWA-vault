/**
 * T6.1b component and logic tests: AC-11 (Next gated on isVerified), AC-12 (the ADR 0017
 * banner cannot be dismissed), AC-13 (a ReserveTooLow revert shows the §3.4 sentence and
 * no hex), the golden metadataHash (point 2), the state-branch table (point 5), clause 1
 * with pq-core's WASM build (point 3) and the signer rules (point 4).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { EIP1193Provider } from "viem";
import {
  BAD_ATTESTATION_SIG_SENTENCE,
  MS1_RESERVE_BANNER,
  admittedValuationStaleCondition,
  assetIdOf,
  attestationMessage,
  attestationMismatchSentence,
  metadataHash,
  reserveTooLowSentence,
  type FixtureAttestation,
  type OnboardingInput,
} from "@rwa-vault/types";
import {
  GOLD_LOT_001,
  GOLD_LOT_001_METADATA_HASH,
} from "../../../../packages/types/src/__tests__/fixtures.js";
import { ChainRevert, connect, signerProblem, type OnboardingChain } from "../onboarding/chain.js";
import { checkClause1 } from "../onboarding/clause1.js";
import type { Deployment } from "../onboarding/deployments.js";
import {
  AssetState,
  ZERO_ADDRESS,
  ZERO_HASH,
  mintPreflight,
  stateBranch,
  type AssetSnapshot,
} from "../onboarding/logic.js";
import { AdmitStep } from "../ui/AdmitStep.js";
import { AssetStep } from "../ui/AssetStep.js";
import { AttestationStep } from "../ui/AttestationStep.js";
import { MintStep } from "../ui/MintStep.js";

afterEach(cleanup);

const NOW = 1_800_000_000n;
const TOKEN = "0x05Aa229Aec102f78CE0E852A812a388F076Aa555" as const;
const DEPLOYMENT: Deployment = {
  chainId: 31337,
  owner: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  agent: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  submitter: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
  identityRegistry: "0x712516e61C8B383dF4A63CFe83d7701Bce54B03e",
  assetRegistry: "0xbCF26943C0197d2eE0E5D05c716Be60cc2761508",
  attestationSource: "0x59F2f1fCfE2474fD5F0b9BA1E73ca90b143Eb8d0",
  token: TOKEN,
  valuationWindow: 86400,
  kycIssuer: "0x663F3ad617193148711d28f5334eE4Ed07016602",
};
const INPUT: OnboardingInput = { ...GOLD_LOT_001, assetId: "gold-lot-002", token: TOKEN };

function snapshot(over: Partial<AssetSnapshot> = {}): AssetSnapshot {
  return {
    state: AssetState.PENDING,
    tokenOf: TOKEN,
    assetOfToken: assetIdOf("gold-lot-002"),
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
}

function fakeChain(over: Partial<OnboardingChain> = {}): OnboardingChain {
  const fail = () => Promise.reject(new Error("not expected in this test"));
  return {
    chainId: 31337,
    deployment: DEPLOYMENT,
    signer: DEPLOYMENT.agent,
    isVerified: async () => true,
    snapshot: async () => snapshot(),
    register: fail,
    submitAttestation: fail,
    admit: fail,
    mint: fail,
    freeze: fail,
    ...over,
  };
}

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const att = (over: Partial<FixtureAttestation> = {}): FixtureAttestation => ({
  format: "rwa-vault/ms1-fixture-attestation@0",
  algorithm: "ML-DSA-65",
  chainId: 31337,
  assetRef: "gold-lot-002",
  reserve: "999900000000000000000",
  seq: 1,
  valuationTs: Number(NOW) - 600,
  signature: "AAAA",
  ...over,
});

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

/** Presses a sending button, then the confirm button of its preview (AC-T6.4-7). */
const send = (name: string, confirm: string) => {
  fireEvent.click(button(name));
  fireEvent.click(button(confirm));
};

describe("AC-11: step 1 waits for isVerified", () => {
  it("keeps Next disabled while the provider wallet is not verified", async () => {
    let verified = false;
    wrap(<AssetStep chain={fakeChain({ isVerified: async () => verified })} onNext={() => {}} />);
    fireEvent.change(screen.getByLabelText("Onboarding input"), {
      target: { value: JSON.stringify(INPUT) },
    });
    await screen.findByText(/not KYC-verified/);
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);

    verified = true;
    cleanup();
    wrap(<AssetStep chain={fakeChain({ isVerified: async () => verified })} onNext={() => {}} />);
    fireEvent.change(screen.getByLabelText("Onboarding input"), {
      target: { value: JSON.stringify(INPUT) },
    });
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });

  it("lists validator issues and keeps Next disabled", async () => {
    wrap(<AssetStep chain={fakeChain()} onNext={() => {}} />);
    fireEvent.change(screen.getByLabelText("Onboarding input"), {
      target: { value: JSON.stringify({ ...INPUT, fineness: 0 }) },
    });
    await screen.findByText(/\/fineness: must be an integer/);
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("AC-20: a mixed-case address must pass its checksum (DBG-32)", () => {
  const good = INPUT.providerWallet;
  const flipped = good.replace(/[a-f]/, (c) => c.toUpperCase());
  const show = (over: Partial<Record<keyof OnboardingInput, string>>) => {
    wrap(<AssetStep chain={fakeChain()} onNext={() => {}} />);
    fireEvent.change(screen.getByLabelText("Onboarding input"), {
      target: { value: JSON.stringify({ ...INPUT, ...over }) },
    });
  };

  it("names the field and the address, and keeps Next disabled", async () => {
    expect(flipped).not.toBe(good);
    show({ providerWallet: flipped });
    await screen.findByText(new RegExp(`providerWallet: ${flipped} has a wrong checksum`));
    await screen.findByText("The provider wallet is KYC-verified");
    expect(button("Next").disabled).toBe(true);
  });

  it("checks the token address too", async () => {
    const token = TOKEN.replace(/[a-fA-F](?=[^a-fA-F]*$)/, (c) =>
      c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase(),
    );
    show({ token });
    await screen.findByText(new RegExp(`token: ${token} has a wrong checksum`));
  });

  it("accepts all small letters", async () => {
    show({ providerWallet: good.toLowerCase(), token: TOKEN.toLowerCase() });
    await waitFor(() => expect(button("Next").disabled).toBe(false));
  });
});

describe("AC-12: the ADR 0017 banner", () => {
  it("is shown on the attestation step and has no way to close it", () => {
    wrap(
      <AttestationStep
        chain={fakeChain()}
        input={INPUT}
        loadKey={async () => new Uint8Array()}
        loadVerify={async () => async () => false}
        onNext={() => {}}
      />,
    );
    const banner = screen.getByTestId("ms1-banner");
    expect(banner.textContent).toBe(MS1_RESERVE_BANNER);
    expect(banner.querySelector("button")).toBeNull();
    expect(screen.queryByRole("button", { name: /dismiss|close|hide/i })).toBeNull();
  });
});

describe("AC-13: a revert is shown as the sentence, never as hex", () => {
  it("renders ReserveTooLow with R and S and no selector or hex anywhere", async () => {
    const R = 999_900_000_000_000_000_000n;
    const S = 1_000_000_000_000_000_000_000n;
    const chain = fakeChain({
      snapshot: async () =>
        snapshot({ sourceSeq: 1n, sourceReserve: S, sourceValuationTs: NOW - 600n }),
      admit: async () => {
        throw new ChainRevert({ errorName: "ReserveTooLow", args: [R, S] });
      },
    });
    // The client-side pre-check passes (the envelope covers S); the chain refuses anyway.
    const v = { ok: true as const, att: att({ reserve: S.toString() }), envelopeHash: ZERO_HASH };
    const { container } = wrap(
      <AdmitStep chain={chain} input={INPUT} verified={v} onNext={() => {}} />,
    );
    await screen.findByRole("button", { name: "Admit" });
    send("Admit", "Admit now");
    await screen.findByText(reserveTooLowSentence(R, S));
    expect(container.innerHTML).not.toMatch(/0x[0-9a-fA-F]/);
  });

  it("names a failing clause before anything is sent", async () => {
    const v = { ok: true as const, att: att({ reserve: "1" }), envelopeHash: ZERO_HASH };
    wrap(<AdmitStep chain={fakeChain()} input={INPUT} verified={v} onNext={() => {}} />);
    await screen.findByText(
      new RegExp(
        `Clause 3: ${reserveTooLowSentence(1n, BigInt(INPUT.intendedSupply)).replace(/[().]/g, "\\$&")}`,
      ),
    );
    expect(button("Submit attestation").disabled).toBe(true);
    expect(button("Admit").disabled).toBe(true);
  });

  it("shows the multisig calldata when the token is not bound yet", async () => {
    const chain = fakeChain({
      snapshot: async () => snapshot({ tokenOf: ZERO_ADDRESS, assetOfToken: ZERO_HASH }),
    });
    const v = { ok: true as const, att: att(), envelopeHash: ZERO_HASH };
    wrap(<AdmitStep chain={chain} input={INPUT} verified={v} onNext={() => {}} />);
    await screen.findByText(/Waiting for the owner multisig/);
    expect(screen.getByRole("button", { name: "Re-check" })).toBeTruthy();
  });
});

describe("AC-T5.2-9: two keys, two buttons", () => {
  const v = { ok: true as const, att: att(), envelopeHash: ZERO_HASH };
  const recorded = {
    sourceSeq: 1n,
    sourceReserve: BigInt(v.att.reserve),
    sourceValuationTs: BigInt(v.att.valuationTs),
  };
  const admitStep = (signer: "agent" | "submitter", over: Partial<OnboardingChain>) =>
    wrap(
      <AdmitStep
        chain={fakeChain({ signer: DEPLOYMENT[signer], ...over })}
        input={INPUT}
        verified={v}
        onNext={() => {}}
      />,
    );

  it("the submitter can submit and never admit", async () => {
    const sent: unknown[][] = [];
    admitStep("submitter", {
      submitAttestation: async (...args) => {
        sent.push(args);
        return ZERO_HASH;
      },
    });
    await screen.findByText(/connected as the submitter/);
    expect(button("Admit").disabled).toBe(true);
    send("Submit attestation", "Submit now");
    await waitFor(() => expect(sent).toHaveLength(1));
    cleanup();

    admitStep("submitter", { snapshot: async () => snapshot(recorded) });
    await screen.findByText(/matches the signed one/);
    expect(button("Submit attestation").disabled).toBe(true); // once only
    expect(button("Admit").disabled).toBe(true);
  });

  it("the agent can never submit, and admits only once it is recorded", async () => {
    admitStep("agent", {});
    await screen.findByText(/not recorded on chain yet/);
    expect(button("Submit attestation").disabled).toBe(true);
    expect(button("Admit").disabled).toBe(true);
    cleanup();

    const sent: unknown[][] = [];
    admitStep("agent", {
      snapshot: async () => snapshot(recorded),
      admit: async (...args) => {
        sent.push(args);
        return ZERO_HASH;
      },
    });
    await screen.findByText(/matches the signed one/);
    expect(button("Submit attestation").disabled).toBe(true);
    send("Admit", "Admit now");
    await waitFor(() => expect(sent).toHaveLength(1));
  });

  it.each([
    ["reserve", { sourceReserve: 9_999n * 10n ** 18n }],
    ["valuationTs", { sourceValuationTs: NOW }],
    ["envelopeHash", { sourceEnvelopeHash: `0x${"1".repeat(64)}` as const }],
  ])("a different %s on chain disables Admit and says so", async (field, over) => {
    admitStep("agent", { snapshot: async () => snapshot({ ...recorded, ...over }) });
    await screen.findByText(attestationMismatchSentence(field));
    expect(screen.queryByText(/not recorded on chain yet/)).toBeNull();
    expect(button("Admit").disabled).toBe(true);
  });

  it("DBG-12: shows no 'not recorded on chain yet' sentence on a tampered record", async () => {
    admitStep("agent", {
      snapshot: async () => snapshot({ ...recorded, sourceSeq: 1n, sourceReserve: 1n }),
    });
    await screen.findByText(attestationMismatchSentence("reserve"));
    expect(screen.queryByText(/not recorded on chain yet/)).toBeNull();
  });

  it("DBG-08: treats a reverted transaction receipt as ChainRevert", async () => {
    const txHash = `0x${"ab".repeat(32)}`;
    const provider = {
      async request({ method }) {
        if (method === "eth_requestAccounts") return [DEPLOYMENT.agent];
        if (method === "eth_chainId") return "0x7a69";
        if (method === "eth_blockNumber") return "0x1";
        if (method === "eth_call") return "0x";
        if (method === "eth_estimateGas") return "0x30000";
        if (method === "eth_gasPrice" || method === "eth_maxPriorityFeePerGas") return "0x1";
        if (method === "eth_getTransactionCount") return "0x0";
        if (method === "eth_sendTransaction") return txHash;
        if (method === "eth_getBlockByNumber") {
          return {
            number: "0x1",
            hash: `0x${"11".repeat(32)}`,
            parentHash: ZERO_HASH,
            timestamp: `0x${NOW.toString(16)}`,
            gasLimit: "0x1c9c380",
            gasUsed: "0x10000",
            baseFeePerGas: "0x0",
          };
        }
        if (method === "eth_getTransactionByHash") {
          return {
            hash: txHash,
            blockHash: `0x${"11".repeat(32)}`,
            blockNumber: "0x1",
            from: DEPLOYMENT.agent,
            to: DEPLOYMENT.assetRegistry,
            gas: "0x30000",
            gasPrice: "0x1",
            input: "0x",
            nonce: "0x0",
            transactionIndex: "0x0",
            value: "0x0",
            type: "0x2",
            r: `0x${"11".repeat(32)}`,
            s: `0x${"22".repeat(32)}`,
            v: "0x0",
          };
        }
        if (method === "eth_getTransactionReceipt") {
          return {
            transactionHash: txHash,
            transactionIndex: "0x0",
            blockHash: `0x${"11".repeat(32)}`,
            blockNumber: "0x1",
            from: DEPLOYMENT.agent,
            to: DEPLOYMENT.assetRegistry,
            cumulativeGasUsed: "0x10000",
            gasUsed: "0x10000",
            logs: [],
            logsBloom: `0x${"00".repeat(256)}`,
            status: "0x0",
            type: "0x2",
          };
        }
        return null;
      },
    } as EIP1193Provider;
    const chain = await connect({ kind: "injected", provider }, () => DEPLOYMENT);
    await expect(chain.admit(assetIdOf("gold-lot-002"), 0n)).rejects.toThrow(ChainRevert);
  });

  it("mints only as the agent and only on the signed reserve", async () => {
    const live = {
      state: AssetState.LIVE,
      lastSeq: 1n,
      reserve: BigInt(v.att.reserve),
      valuationTs: BigInt(v.att.valuationTs),
    };
    const mintStep = (signer: "agent" | "submitter", over = {}) =>
      wrap(
        <MintStep
          chain={fakeChain({
            signer: DEPLOYMENT[signer],
            snapshot: async () => snapshot({ ...live, ...over }),
          })}
          input={INPUT}
          verified={v}
        />,
      );
    const mint = async () =>
      ((await screen.findByRole("button", { name: /^Mint/ })) as HTMLButtonElement).disabled;
    mintStep("agent");
    expect(await mint()).toBe(false);
    cleanup();
    mintStep("submitter");
    expect(await mint()).toBe(true);
    cleanup();
    mintStep("agent", { reserve: live.reserve * 10n });
    expect(await mint()).toBe(true);
    expect(screen.getByText(attestationMismatchSentence("admitted reserve"))).toBeTruthy();
  });
});

describe("ruling 1: register shows what it commits", () => {
  it("test_RegisterNeedsConfirmOfHashedFields", async () => {
    const calls: unknown[][] = [];
    const chain = fakeChain({
      snapshot: async () =>
        snapshot({
          state: AssetState.UNREGISTERED,
          tokenOf: ZERO_ADDRESS,
          assetOfToken: ZERO_HASH,
        }),
      register: async (...args) => {
        calls.push(args);
        return ZERO_HASH;
      },
    });
    const v = { ok: true as const, att: att(), envelopeHash: ZERO_HASH };
    wrap(<AdmitStep chain={chain} input={INPUT} verified={v} onNext={() => {}} />);
    const button = (await screen.findByRole("button", {
      name: "Register asset",
    })) as HTMLButtonElement;
    const panel = screen.getByLabelText("Register");
    for (const value of [
      INPUT.assetId,
      INPUT.description,
      INPUT.grossWeight,
      String(INPUT.fineness),
      INPUT.valuationBasis.source,
      INPUT.valuationBasis.currency,
      INPUT.valuationBasis.unitValue,
      INPUT.custodianId,
      metadataHash(INPUT),
    ]) {
      expect(panel.textContent).toContain(value);
    }
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(calls).toHaveLength(0);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(calls).toHaveLength(0); // AC-T6.4-7: the preview sends nothing
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Register now" }));
    await waitFor(() =>
      expect(calls).toEqual([
        [assetIdOf(INPUT.assetId), metadataHash(INPUT), INPUT.assetId, expect.any(Function)],
      ]),
    );
  });
});

describe("point 2: metadataHash", () => {
  it("reproduces GOLD_LOT_001_METADATA_HASH", () => {
    expect(metadataHash(GOLD_LOT_001)).toBe(GOLD_LOT_001_METADATA_HASH);
  });
});

describe("point 5: the T6.1a state-branch table", () => {
  const I = 999_900_000_000_000_000_000n;
  it.each([
    [AssetState.UNREGISTERED, 0n, "register"],
    [AssetState.PENDING, 0n, "admit"],
    [AssetState.LIVE, 0n, "mint"],
    [AssetState.LIVE, I, "already-live"],
    [AssetState.LIVE, 1n, "refuse"],
    [AssetState.FROZEN, 0n, "refuse"],
  ] as const)("state %i with supply %s → %s", (state, supply, kind) => {
    expect(stateBranch(snapshot({ state, totalSupply: supply }), I).kind).toBe(kind);
  });

  it("the mint pre-flight names the failing condition", () => {
    const live = snapshot({ state: AssetState.LIVE, reserve: I, valuationTs: NOW - 60n });
    expect(mintPreflight(live, I)).toBeUndefined();
    // The same sentence as the command (T6.1a ruling of 2026-12-25), naming the route.
    expect(mintPreflight({ ...live, valuationTs: NOW - 90000n }, I)).toBe(
      admittedValuationStaleCondition(NOW - 90000n, live.window),
    );
    expect(mintPreflight(live, I + 1n)).toMatch(/exceeds the reserve/);
  });
});

describe("point 4: signer rules", () => {
  it("refuses the owner key, and the dev key off anvil", () => {
    expect(signerProblem("anvil-dev-key", 31337, DEPLOYMENT.agent, DEPLOYMENT)).toBeUndefined();
    expect(signerProblem("injected", 31337, DEPLOYMENT.submitter, DEPLOYMENT)).toBeUndefined();
    expect(signerProblem("injected", 31337, TOKEN, DEPLOYMENT)).toMatch(/neither the agent nor/);
    expect(signerProblem("anvil-dev-key", 31337, DEPLOYMENT.owner, DEPLOYMENT)).toMatch(
      /owner key/,
    );
    expect(signerProblem("injected", 421614, DEPLOYMENT.agent, undefined)).toMatch(
      /No M3 deployment/,
    );
    expect(signerProblem("anvil-dev-key", 421614, DEPLOYMENT.agent, DEPLOYMENT)).toMatch(
      /only allowed on the local anvil/,
    );
  });
});

// vitest runs from apps/ops-console.
const PKG = resolve(process.cwd(), "../../packages/pq-core/pkg") + "/";
const HAS_PKG = existsSync(`${PKG}rwa_vault_pq_core_bg.wasm`);
// T6.1b ruling 2: in CI a missing build is a failure; locally it is a printed skip.
if (!HAS_PKG && !process.env.CI) console.warn("SKIPPED: build pq-core wasm first (pnpm pq:wasm)");
describe.skipIf(!HAS_PKG && !process.env.CI)(
  "point 3: clause 1 with pq-core WASM (`pnpm pq:wasm`)",
  () => {
    it("accepts the custodian's signature and rejects a tampered envelope", async () => {
      if (!HAS_PKG)
        throw new Error(
          "packages/pq-core/pkg is missing: CI must run `pnpm pq:wasm` before this test",
        );
      const w = await import(/* @vite-ignore */ `${PKG}rwa_vault_pq_core.js`);
      w.initSync({ module: readFileSync(`${PKG}rwa_vault_pq_core_bg.wasm`) });
      w.init();
      const kp = w.keygen("ml-dsa-65");
      const body = att();
      const sig = w.sign("ml-dsa-65", kp.privateKey, attestationMessage(body));
      const env = { ...body, signature: Buffer.from(sig).toString("base64") };
      const verify = async (p: Uint8Array, m: Uint8Array, s: Uint8Array) =>
        w.verify("ml-dsa-65", p, m, s) as boolean;
      const enc = (o: unknown) => new TextEncoder().encode(JSON.stringify(o));
      const args = {
        publicKey: kp.publicKey as Uint8Array,
        chainId: 31337,
        assetRef: "gold-lot-002",
        verify,
      };

      const good = await checkClause1({ ...args, bytes: enc(env) });
      expect(good.ok).toBe(true);
      const bad = await checkClause1({ ...args, bytes: enc({ ...env, reserve: "1" }) });
      expect(bad).toEqual({ ok: false, reason: BAD_ATTESTATION_SIG_SENTENCE });
    });
  },
);
