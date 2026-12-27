/**
 * S6: the figures, the words and the bar all equal what the chain says, for LIVE, FROZEN, stale
 * and the rest (AC-UI-5, AC-T6.4-6); no wallet and no write exists in the page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { PublicClient } from "viem";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../App.js";
import { deploymentFor, explorerLink, type Deployment } from "../network.js";
import { isStale, readRegistry } from "../registry.js";

const G = 10n ** 18n;
const NOW = 1_800_000_000n;
const DAY = 86_400n;
const ID = `0x${"aa".repeat(32)}` as const;
const OTHER = `0x${"bb".repeat(32)}` as const;
const ZERO = "0x0000000000000000000000000000000000000000";
const D: Deployment = {
  chainId: 31337,
  deployBlock: 1,
  assetRegistry: "0xbCF26943C0197d2eE0E5D05c716Be60cc2761508",
  token: "0x05Aa229Aec102f78CE0E852A812a388F076Aa555",
};

const LIVE = {
  assetRefOf: "gold-lot-002",
  stateOf: 2,
  reserveOf: 13332n * 10n ** 17n,
  lastSequenceOf: 7n,
  valuationTsOf: NOW - 60n,
  valuationWindowOf: DAY,
  tokenOf: D.token as string,
  metadataHashOf: ID as string,
  totalSupply: 9999n * 10n ** 17n,
};
type Facts = Partial<typeof LIVE>;

/** A chain that answers from `lots`, and remembers at which block it was asked. */
function chain(
  lots: Record<string, Facts>,
  { logsFail = false, chainId = 31337 } = {},
): { client: PublicClient; blocks: Set<bigint> } {
  const blocks = new Set<bigint>();
  const client = {
    getChainId: async () => chainId,
    getBlock: async () => ({ number: 31n, timestamp: NOW }),
    getLogs: async () => {
      if (logsFail) throw new Error("range too wide");
      return Object.keys(lots).map((assetId) => ({ args: { assetId } }));
    },
    readContract: async (c: { functionName: string; args: string[]; blockNumber: bigint }) => {
      blocks.add(c.blockNumber);
      if (c.functionName === "attestationSource") return D.assetRegistry;
      if (c.functionName === "assetOfToken") return ID;
      const lot = { ...LIVE, ...lots[c.args[0] ?? ID] } as Record<string, unknown>;
      return lot[c.functionName];
    },
  };
  return { client: client as unknown as PublicClient, blocks };
}

function show(read: () => ReturnType<typeof readRegistry>, deployment: Deployment | undefined = D) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <App deployment={deployment} read={read} />
    </QueryClientProvider>,
  );
}
const showLot = (f: Facts) => show(() => readRegistry(chain({ [ID]: f }).client, D));
const figure = async (id: string) => (await screen.findByTestId(id)).textContent;
const brightShare = () => {
  const { bright, total } = screen.getByRole("img").dataset;
  return Number(bright) / Number(total);
};

beforeEach(() => {
  location.hash = "";
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  window.matchMedia = (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as never;
});
afterEach(cleanup);

describe("AC-UI-5: the page and the bar say what the chain says", () => {
  it("LIVE", async () => {
    showLot({});
    expect(await figure("reserve")).toBe("1,333.2 g");
    expect(await figure("issued")).toBe("999.9 g");
    expect(await figure("left")).toBe("333.3 g");
    expect(await figure("slip")).toBe("7");
    expect(await figure("block")).toBe("31");
    expect(brightShare()).toBe(0.75);
    expect(screen.getByText("LIVE")).toBeTruthy();
    expect(screen.queryByText("SLIP OUT OF DATE")).toBeNull();
    expect(screen.getByText("Can still be issued")).toBeTruthy();
    expect(screen.getByText("15 January 2027, 07:59 UTC")).toBeTruthy();
  });

  it("FROZEN: same figures, nothing moves, and it does not promise more tokens", async () => {
    showLot({ stateOf: 3 });
    expect(await figure("issued")).toBe("999.9 g");
    expect(brightShare()).toBe(0.75);
    expect(screen.getByText("FROZEN")).toBeTruthy();
    expect(screen.getByText(/Issuing is stopped/)).toBeTruthy();
    expect(screen.getByText("Not issued")).toBeTruthy();
    expect(screen.queryByText("Can still be issued")).toBeNull();
    expect(screen.queryByRole("button", { name: /movement/ })).toBeNull();
  });

  it("stale: still LIVE on chain, and says the slip is out of date", async () => {
    showLot({ valuationTsOf: NOW - DAY - 1n });
    expect(await figure("reserve")).toBe("1,333.2 g");
    expect(brightShare()).toBe(0.75);
    expect(screen.getByText("LIVE")).toBeTruthy();
    expect(screen.getByText("SLIP OUT OF DATE")).toBeTruthy();
    expect(screen.getByText("Was valid until")).toBeTruthy();
    expect(screen.getByText("Not issued")).toBeTruthy();
  });

  it("PENDING: no slip, no tokens", async () => {
    showLot({
      stateOf: 1,
      reserveOf: 0n,
      lastSequenceOf: 0n,
      valuationTsOf: 0n,
      totalSupply: 0n,
      tokenOf: ZERO,
    });
    expect(await figure("reserve")).toBe("0 g");
    expect(brightShare()).toBe(0);
    expect(screen.getByText("None accepted yet.")).toBeTruthy();
    expect(screen.queryByText("SLIP OUT OF DATE")).toBeNull();
    expect(screen.queryByText("Gold token")).toBeNull();
  });

  it("says so when more is issued than the last slip holds", async () => {
    showLot({ reserveOf: 500n * G });
    expect(await figure("left")).toBe("0 g");
    expect(screen.getByRole("alert").textContent).toMatch(/More tokens exist than the gold/);
  });
});

describe("reading", () => {
  it("takes every figure from one block", async () => {
    const { client, blocks } = chain({ [ID]: {} });
    await readRegistry(client, D);
    expect([...blocks]).toEqual([31n]);
  });

  it("uses the contract's freshness rule: age equal to the window passes", () => {
    expect(isStale(1n, NOW - DAY, DAY, NOW)).toBe(false);
    expect(isStale(1n, NOW - DAY - 1n, DAY, NOW)).toBe(true);
    expect(isStale(1n, NOW + 1n, DAY, NOW)).toBe(true);
    expect(isStale(1n, NOW, 0n, NOW)).toBe(true);
    expect(isStale(0n, 0n, DAY, NOW)).toBe(false);
  });

  it("keeps the token's own lot when the search is refused, and says the list may be short", async () => {
    show(() => readRegistry(chain({ [ID]: {} }, { logsFail: true }).client, D));
    expect(await figure("issued")).toBe("999.9 g");
    expect(screen.getByText(/could not be read in full/)).toBeTruthy();
  });

  it("shows no figure from another chain", async () => {
    const { client } = chain({ [ID]: {} }, { chainId: 1 });
    await expect(readRegistry(client, D)).rejects.toThrow(/expected chain 31337/);
  });

  it("lists all lots and opens the one in the address bar", async () => {
    location.hash = "#gold-lot-003";
    const lots = { [ID]: {}, [OTHER]: { assetRefOf: "gold-lot-003", stateOf: 3 } };
    show(() => readRegistry(chain(lots).client, D));
    const open = await screen.findByRole("region", { name: "gold-lot-003" });
    expect(within(open).getByText("FROZEN")).toBeTruthy();
    expect(screen.getByRole("link", { name: "gold-lot-002" })).toBeTruthy();
  });
});

it("DBG-20: a damaged address still shows the default lot", async () => {
  location.hash = "#%";
  showLot({});
  expect(await figure("reserve")).toBe("1,333.2 g");
});

describe("when there is nothing to show", () => {
  it("explains a chain that cannot be reached, without figures", async () => {
    show(() => Promise.reject(new Error("fetch failed")));
    const alert = await screen.findByRole("alert", {}, { timeout: 4000 });
    expect(alert.textContent).toMatch(/cannot be reached, so no figures are shown/);
    expect(screen.queryByTestId("reserve")).toBeNull();
  });

  it("explains a network without a deployment", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App deployment={undefined} read={() => Promise.reject(new Error("must not be called"))} />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/No gold registry has been deployed/)).toBeTruthy();
  });
});

describe("AC-T6.4-6: links and rights", () => {
  it("links to Arbiscan on Arbitrum Sepolia and to nothing on the practice chain", () => {
    expect(explorerLink(421614, D.token)).toBe(`https://sepolia.arbiscan.io/address/${D.token}`);
    expect(explorerLink(31337, D.token)).toBeUndefined();
    expect(deploymentFor(421614, { a: D })).toBeUndefined();
    expect(deploymentFor(31337, { a: D })).toBe(D);
  });

  it("puts the explorer link on the page", async () => {
    const d = { ...D, chainId: 421614 };
    show(() => readRegistry(chain({ [ID]: {} }, { chainId: 421614 }).client, d), d);
    const link = await screen.findByRole("link", { name: "Open token address in the explorer" });
    expect(link.getAttribute("href")).toBe(`https://sepolia.arbiscan.io/address/${D.token}`);
    expect(
      screen.getByText(/PUBLIC TEST NETWORK, Arbitrum Sepolia\. Simulated custodian\./),
    ).toBeTruthy();
  });

  it("has no wallet and no way to write", () => {
    // vitest runs from apps/gold-registry.
    const src = readdirSync("src")
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => readFileSync(`src/${f}`, "utf8"))
      .join("\n");
    expect(src).not.toMatch(
      /ethereum|createWalletClient|writeContract|sendTransaction|privateKey|viem\/accounts/,
    );
  });
});
