/**
 * T5.3a §1, screen S4: what is signed (AC-T5.3a-3), the link that travels between the people,
 * who may do which step (AC-T6.4-4), and that every send is previewed (AC-T6.4-7). The
 * contracts' side of AC-T5.3a-1 and -2 is contracts/test/registry/InvestorApproval.t.sol.
 */
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeAbiParameters, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  approvalRole,
  type ApprovalChain,
  type ApprovalRole,
  type ApprovalStatus,
} from "../approval/chain.js";
import { CLAIM_DATA, KYC_TOPIC, claimHash } from "../approval/claim.js";
import { approvalSigner, approvalTypedData } from "../approval/consent.js";
import { parseRequest, requestLink, type ApprovalRequest } from "../approval/request.js";
import type { Deployment } from "../onboarding/deployments.js";
import { ZERO_ADDRESS, ZERO_HASH } from "../onboarding/logic.js";
import { ApprovePage } from "../ui/ApprovePage.js";

afterEach(cleanup);

const WALLET = "0x90F79bf6EB2c4f870365E785982E1f101E93b906" as const;
const IDENTITY = "0xa85233C63b9Ee964Add6F2cffe00Fd84eb32338f" as const;
const OTHER = "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc" as const;
const SIG = `0x${"ab".repeat(65)}` as Hex;
// The public anvil test key of account 2, the practice chain's KYC officer.
const OFFICER_PK = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";
const DEPLOYMENT: Deployment = {
  chainId: 31337,
  owner: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  agent: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  submitter: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
  kycIssuer: "0x663F3ad617193148711d28f5334eE4Ed07016602",
  identityRegistry: "0x712516e61C8B383dF4A63CFe83d7701Bce54B03e",
  assetRegistry: "0xbCF26943C0197d2eE0E5D05c716Be60cc2761508",
  attestationSource: "0x59F2f1fCfE2474fD5F0b9BA1E73ca90b143Eb8d0",
  token: "0x05Aa229Aec102f78CE0E852A812a388F076Aa555",
  valuationWindow: 86400,
};

describe("what the officer signs", () => {
  it("AC-T5.3a-3: the claim says SIMULATED kyc and nothing about the person", () => {
    const parts = decodeAbiParameters([{ type: "string" }, { type: "uint256" }], CLAIM_DATA);
    expect(parts).toEqual(["SIMULATED kyc", KYC_TOPIC]);
  });

  it("makes exactly the vector that the forge test feeds to ClaimIssuer", async () => {
    // vitest runs from apps/ops-console.
    const v = JSON.parse(readFileSync("../../packages/types/fixtures/kyc-claim.json", "utf8"));
    const officer = privateKeyToAccount(OFFICER_PK);
    expect(v).toEqual({
      officer: officer.address,
      identity: IDENTITY,
      topic: Number(KYC_TOPIC),
      data: CLAIM_DATA,
      claimHash: claimHash(IDENTITY),
      signature: await officer.signMessage({ message: { raw: claimHash(IDENTITY) } }),
    });
  });
});

describe("the request link", () => {
  const full: ApprovalRequest = {
    chainId: 421614,
    wallet: WALLET,
    identity: IDENTITY,
    country: 586,
    signature: SIG,
    approval: SIG,
  };

  it("survives the trip, whole or as a pasted link", () => {
    const link = requestLink("http://localhost:5173/", full);
    expect(parseRequest(link)).toEqual({ request: full });
    expect(parseRequest(new URL(link).hash)).toEqual({ request: full });
    const first = { chainId: 31337, wallet: WALLET, identity: IDENTITY };
    expect(parseRequest(requestLink("http://localhost:5173/", first))).toEqual({ request: first });
  });

  it("holds only addresses, the chain, the country number and the signatures", () => {
    const query = new URLSearchParams(requestLink("http://x/", full).split("?")[1]);
    expect([...query.keys()].sort()).toEqual([
      "approval",
      "chain",
      "country",
      "identity",
      "signature",
      "wallet",
    ]);
  });

  it.each([
    ["wallet", "0x1234"],
    ["identity", "nobody"],
    ["signature", "0xab"],
    ["approval", "0xab"],
    ["country", "0"],
    ["country", "70000"],
    ["chain", "x"],
  ])("refuses a broken %s", (name, value) => {
    const link = requestLink("http://x/", full).replace(
      new RegExp(`${name}=[^&]*`),
      `${name}=${value}`,
    );
    expect(parseRequest(link)).toEqual({ problem: expect.stringMatching(/link is not complete/) });
  });

  it("is nothing when there is no request", () => {
    expect(parseRequest("#approve")).toBeUndefined();
    expect(parseRequest("")).toBeUndefined();
  });
});

describe("one wallet, one role", () => {
  it("names the four roles", () => {
    expect(approvalRole(OTHER, DEPLOYMENT, true)).toBe("officer");
    expect(approvalRole(DEPLOYMENT.agent, DEPLOYMENT, false)).toBe("agent");
    expect(approvalRole(WALLET, DEPLOYMENT, false)).toBe("investor");
    expect(() => approvalRole(DEPLOYMENT.owner, DEPLOYMENT, false)).toThrow(/owner/);
    expect(() => approvalRole(DEPLOYMENT.submitter, DEPLOYMENT, false)).toThrow(/submitter/);
  });
});

const EMPTY: ApprovalStatus = {
  listedIdentity: ZERO_ADDRESS,
  verified: false,
  ownedByWallet: true,
  claimHeld: false,
};

function setup(
  role: ApprovalRole,
  request: ApprovalRequest | undefined,
  status: Partial<ApprovalStatus> = {},
  over: Partial<ApprovalChain> = {},
) {
  const signer: Record<ApprovalRole, Address> = {
    investor: WALLET,
    officer: OTHER,
    agent: DEPLOYMENT.agent,
  };
  const sent = {
    createIdentity: vi.fn(async () => IDENTITY as Address),
    signClaim: vi.fn(async () => SIG),
    signApproval: vi.fn(async () => SIG),
    addClaim: vi.fn(async () => ZERO_HASH),
    register: vi.fn(async () => ZERO_HASH),
  };
  const chain: ApprovalChain = {
    chainId: 31337,
    deployment: DEPLOYMENT,
    signer: signer[role],
    role,
    status: async () => ({ ...EMPTY, ...status }),
    claimValid: async () => true,
    approvalValid: async () => true,
    ...sent,
    ...over,
  };
  const seen: ApprovalRequest[] = [];
  function Host() {
    const [r, setR] = useState(request);
    return (
      <ApprovePage
        chain={chain}
        request={r}
        base="http://localhost:5173/"
        onRequest={(next) => {
          seen.push(next);
          setR(next);
        }}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Host />
    </QueryClientProvider>,
  );
  return { sent, seen };
}

const asked: ApprovalRequest = { chainId: 31337, wallet: WALLET, identity: IDENTITY };
const signed: ApprovalRequest = { ...asked, country: 586, signature: SIG, approval: SIG };
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/** Opens the preview, goes back, checks nothing was sent, then confirms. */
async function previewThenSend(name: string, confirm: string, call: ReturnType<typeof vi.fn>) {
  const open = (await screen.findByRole("button", { name })) as HTMLButtonElement;
  await waitFor(() => expect(open.disabled).toBe(false));
  fireEvent.click(open);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Go back" }));
  expect(call).not.toHaveBeenCalled();
  press(name);
  press(confirm);
  await waitFor(() => expect(call).toHaveBeenCalledTimes(1));
}

describe("the four steps", () => {
  it("1: the investor creates an identity and gets a link for the officer", async () => {
    const { sent, seen } = setup("investor", undefined);
    await previewThenSend("Create my identity", "Create it now", sent.createIdentity);
    await waitFor(() => expect(seen).toEqual([asked]));
    const link = (await screen.findByLabelText(/Link for the KYC officer/)) as HTMLInputElement;
    expect(parseRequest(link.value)).toEqual({ request: asked });
  });

  it("2: the officer signs only after ticking and giving the country", async () => {
    const { sent, seen } = setup("officer", asked);
    const sign = (await screen.findByRole("button", {
      name: "Sign the approval",
    })) as HTMLButtonElement;
    expect(sign.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(sign.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Country/), { target: { value: "586" } });
    await previewThenSend("Sign the approval", "Sign now", sent.signClaim);
    expect(sent.signClaim).toHaveBeenCalledWith(IDENTITY);
    expect(sent.signApproval).toHaveBeenCalledWith({ ...asked, country: 586 });
    await waitFor(() => expect(seen).toEqual([signed]));
  });

  it("2: the officer is told to keep one key per network, because the claim names no chain", async () => {
    setup("officer", asked);
    await screen.findByText(/Use a separate officer key for each network/);
    expect(screen.getByText(/never use the public network's key on a practice copy/)).toBeTruthy();
  });

  it("2: the officer cannot sign for an identity that the wallet does not own", async () => {
    const { sent } = setup("officer", asked, { ownedByWallet: false });
    await screen.findByText(/does not belong to this wallet/);
    expect(screen.queryByRole("button", { name: "Sign the approval" })).toBeNull();
    expect(sent.signClaim).not.toHaveBeenCalled();
  });

  it("3: the investor adds the signature", async () => {
    const { sent } = setup("investor", signed);
    await previewThenSend("Add the signature", "Add it now", sent.addClaim);
    expect(sent.addClaim).toHaveBeenCalledWith(IDENTITY, SIG, expect.any(Function));
  });

  it("AC-T5.3a-2: a signature by any other key is named and cannot be added", async () => {
    setup("investor", signed, {}, { claimValid: async () => false });
    await screen.findByText(/not signed by the KYC officer/);
    expect(screen.queryByRole("button", { name: "Add the signature" })).toBeNull();
  });

  it("4: the agent registers the wallet with its country", async () => {
    const { sent } = setup("agent", signed, { claimHeld: true });
    await previewThenSend("Register the investor", "Register now", sent.register);
    expect(sent.register).toHaveBeenCalledWith(WALLET, IDENTITY, 586, expect.any(Function));
  });

  it("says Approved only when the chain says so", async () => {
    setup("agent", signed, { claimHeld: true, listedIdentity: IDENTITY, verified: true });
    await screen.findByText("Approved");
    cleanup();
    setup("agent", signed, { claimHeld: true, listedIdentity: IDENTITY });
    await screen.findByText(/on the list, but the chain does not accept it/);
    expect(screen.queryByText("Approved")).toBeNull();
  });
});

describe("AC-T6.4-4: a wrong wallet is told whose step it is", () => {
  it.each([
    ["officer", undefined, {}, /investor starts/],
    ["investor", asked, {}, /KYC officer signs/],
    ["agent", asked, {}, /KYC officer signs/],
    ["officer", signed, {}, /investor adds/],
    ["investor", signed, { claimHeld: true }, /agent registers/],
  ] as const)("%s at step %#", async (role, request, status, text) => {
    const { sent } = setup(role, request, status);
    await screen.findByText(text);
    for (const name of [
      "Create my identity",
      "Sign the approval",
      "Add the signature",
      "Register the investor",
    ]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    for (const call of Object.values(sent)) expect(call).not.toHaveBeenCalled();
  });

  it("another investor cannot act on this request", async () => {
    setup("investor", signed, {}, { signer: OTHER });
    await screen.findByText(/This request is for another wallet/);
    expect(screen.queryByRole("button", { name: "Add the signature" })).toBeNull();
  });

  it("a request made on another network is refused", async () => {
    setup("officer", { ...asked, chainId: 421614 });
    await screen.findByText(/made on another network/);
    expect(screen.queryByRole("button", { name: "Sign the approval" })).toBeNull();
  });
});

describe("DBG-19: one approval is for one wallet", () => {
  const officer = privateKeyToAccount(OFFICER_PK);
  // Public anvil test key of account 5: nobody in this deployment.
  const stranger = privateKeyToAccount(
    "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
  );
  const REGISTRY = DEPLOYMENT.identityRegistry;
  const what = { ...asked, country: 586 };
  /** The real check of the page, with the officer as the only registered KYC key. */
  const real: Partial<ApprovalChain> = {
    approvalValid: async (r) => (await approvalSigner(31337, REGISTRY, r)) === officer.address,
  };
  const approve = (who = officer, r = what, registry: Address = REGISTRY) =>
    who.signTypedData(approvalTypedData(r.chainId, registry, r));
  const agentSees = async (r: ApprovalRequest) => {
    const { sent } = setup("agent", r, { claimHeld: true }, real);
    return sent;
  };
  const noButton = async () => {
    await screen.findByText(/KYC officer did not approve/);
    expect(screen.queryByRole("button", { name: "Register the investor" })).toBeNull();
  };

  it("AC-T5.3a-7: the typed message holds the chain, registry, wallet, identity and country", () => {
    const t = approvalTypedData(31337, REGISTRY, what);
    expect(t.domain).toMatchObject({ chainId: 31337, verifyingContract: REGISTRY });
    expect(t.message).toEqual({ wallet: WALLET, identity: IDENTITY, country: 586 });
  });

  it("the officer's own approval opens the button", async () => {
    await agentSees({ ...what, signature: SIG, approval: await approve() });
    await screen.findByRole("button", { name: "Register the investor" });
    expect(screen.queryByLabelText(/Country/)).toBeNull(); // the country is signed, not typed
  });

  it.each([
    ["chain id", async () => approve(officer, { ...what, chainId: 421614 })],
    ["identity registry", async () => approve(officer, what, OTHER)],
    ["wallet", async () => approve(officer, { ...what, wallet: OTHER })],
    ["identity", async () => approve(officer, { ...what, identity: OTHER })],
    ["country", async () => approve(officer, { ...what, country: 840 })],
    ["signer", async () => approve(stranger)],
  ])("AC-T5.3a-8: no button when the %s differs", async (_, sign) => {
    await agentSees({ ...what, signature: SIG, approval: await sign() });
    await noButton();
  });

  it("AC-T5.3a-9: a second wallet on an approved identity gets no button", async () => {
    // The first wallet's owner added OTHER to the identity, so the chain says it owns it.
    await agentSees({ ...what, wallet: OTHER, signature: SIG, approval: await approve() });
    await noButton();
    cleanup();
    await agentSees({ ...what, wallet: OTHER }); // and without the approval
    await noButton();
    expect(screen.queryAllByRole("button", { name: /Copy the link|Register|Sign/ })).toEqual([]);
  });

  it("the officer can approve again when the link was lost, and signs only what is missing", async () => {
    const { sent, seen } = setup("officer", asked, { claimHeld: true });
    fireEvent.click(await screen.findByRole("checkbox"));
    fireEvent.change(screen.getByLabelText(/Country/), { target: { value: "586" } });
    await previewThenSend("Sign the approval", "Sign now", sent.signApproval);
    await waitFor(() => expect(seen).toEqual([{ ...what, approval: SIG }]));
    expect(sent.signClaim).not.toHaveBeenCalled();
  });
});
