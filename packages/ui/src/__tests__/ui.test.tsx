import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BAR_ASPECT,
  GrainBar,
  HexValue,
  Notice,
  PreviewDialog,
  StateLabel,
  StepList,
  useKeepFocus,
  brightGrains,
  explorerUrl,
  formatDuration,
  formatGrams,
  formatTime,
  layGrains,
  networkLine,
  shorten,
} from "../index.js";

const G = 10n ** 18n;

beforeEach(() => {
  // jsdom has no modal dialogs, media queries or canvas.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  window.matchMedia = ((media: string) => ({
    media,
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as never;
});
afterEach(cleanup);

describe("amounts and dates", () => {
  it("writes grams exactly", () => {
    expect(formatGrams(0n)).toBe("0 g");
    expect(formatGrams(9999n * 10n ** 17n)).toBe("999.9 g");
    expect(formatGrams(1_250_000n * G)).toBe("1,250,000 g");
    expect(formatGrams(G + 1n)).toBe("1.000000000000000001 g");
    expect(formatGrams(-5n * G)).toBe("-5 g");
  });
  it("writes the time in UTC and shortens addresses", () => {
    expect(formatTime(1_800_000_000n)).toBe("15 January 2027, 08:00 UTC");
    expect(formatDuration(86_006n)).toBe("23 hours 53 minutes");
    expect(formatDuration(86_400n)).toBe("24 hours");
    expect(formatDuration(60n)).toBe("1 minute");
    expect(formatDuration(59n)).toBe("59 seconds");
    expect(shorten("0x05Aa229Aec102f78CE0E852A812a388F076Aa555")).toBe("0x05Aa…a555");
  });
});

describe("the network", () => {
  it("is named the same way on every screen (T6.4 rule 8)", () => {
    expect(networkLine(31337)).toBe("PRACTICE COPY, on this computer. Simulated custodian.");
    expect(networkLine(421614)).toBe("PUBLIC TEST NETWORK, Arbitrum Sepolia. Simulated custodian.");
    expect(networkLine()).toBe("Test network. Simulated custodian.");
  });
  it("has an explorer only where there is one", () => {
    expect(explorerUrl(421614, "tx", "0xab")).toBe("https://sepolia.arbiscan.io/tx/0xab");
    expect(explorerUrl(421614, "address", "0xab")).toBe("https://sepolia.arbiscan.io/address/0xab");
    expect(explorerUrl(31337, "tx", "0xab")).toBeUndefined();
  });
});

describe("the grains", () => {
  it("shows the issued share of the reserve", () => {
    expect(brightGrains(1000n * G, 750n * G, 9000)).toBe(6750);
    expect(brightGrains(G, G, 9000)).toBe(9000);
    expect(brightGrains(G, 0n, 9000)).toBe(0);
    expect(brightGrains(0n, 0n, 9000)).toBe(0);
  });
  it("never rounds to none or to all", () => {
    expect(brightGrains(10n ** 30n, 1n, 9000)).toBe(1);
    expect(brightGrains(10n ** 30n, 10n ** 30n - 1n, 9000)).toBe(8999);
  });
  it("fills the bar when more is issued than the reserve", () => {
    expect(brightGrains(G, 2n * G, 9000)).toBe(9000);
  });
  it("lays exactly the grains asked for, inside the picture, the same every time", () => {
    const a = layGrains(5200);
    expect(a).toHaveLength(5200);
    expect(a.every((g) => g.x >= 0 && g.x <= 1 && g.y >= 0 && g.y <= BAR_ASPECT)).toBe(true);
    expect(layGrains(5200)).toEqual(a);
  });
  it("offers a stop only while it moves", () => {
    const bar = (mood: "live" | "still" | "dimmed") => (
      <GrainBar reserve={4n} supply={3n} mood={mood} label="Bar" />
    );
    const { rerender } = render(bar("live"));
    expect(screen.getByRole("img", { name: "Bar" }).dataset["bright"]).toBe("15000");
    expect(screen.getByRole("button", { name: "Stop the movement" })).toBeTruthy();
    rerender(bar("still"));
    expect(screen.queryByRole("button")).toBeNull();
    rerender(bar("dimmed"));
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("components", () => {
  it("says every state in words", () => {
    render(<StateLabel state="FROZEN" stale />);
    expect(screen.getByText("FROZEN")).toBeTruthy();
    expect(screen.getByText("SLIP OUT OF DATE")).toBeTruthy();
  });
  it("marks the current step", () => {
    render(<StepList steps={["One", "Two", "Three"]} current={1} />);
    const items = screen.getAllByRole("listitem");
    expect(items.map((i) => i.getAttribute("aria-current"))).toEqual([null, "step", null]);
    expect(items[0]!.textContent).toContain("Done");
  });
  it("copies the full address and links to the explorer only where there is one", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const address = "0x05Aa229Aec102f78CE0E852A812a388F076Aa555";
    const { rerender } = render(<HexValue value={address} what="token address" />);
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copy token address" }));
    await screen.findByText("Copied");
    expect(writeText).toHaveBeenCalledWith(address);
    rerender(<HexValue value={address} what="token address" href="https://example.test/a" />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("https://example.test/a");
  });
  it("names the kind of notice", () => {
    render(<Notice kind="error">It did not work.</Notice>);
    expect(screen.getByText("Problem")).toBeTruthy();
  });
  it("sends only on confirm", () => {
    const yes = vi.fn();
    const no = vi.fn();
    render(
      <PreviewDialog title="Admit?" confirm="Admit" onConfirm={yes} onCancel={no}>
        <p>What will happen</p>
      </PreviewDialog>,
    );
    const back = screen.getByRole("button", { name: "Go back" });
    expect(document.activeElement).toBe(back);
    fireEvent.click(back);
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(no).toHaveBeenCalledTimes(2);
    expect(yes).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Admit" }));
    expect(yes).toHaveBeenCalledTimes(1);
  });
});

describe("DBG-24: the keyboard keeps its place", () => {
  function Steps() {
    const [open, setOpen] = useState(false);
    const [step, setStep] = useState(1);
    const ref = useKeepFocus<HTMLDivElement>(step);
    return (
      <div ref={ref}>
        <h2>Step {step}</h2>
        <button key={step} onClick={() => setOpen(true)}>
          Open {step}
        </button>
        {open && (
          <PreviewDialog
            title="Sure?"
            confirm="Yes"
            onCancel={() => setOpen(false)}
            onConfirm={() => {
              setOpen(false);
              setStep(step + 1);
            }}
          >
            text
          </PreviewDialog>
        )}
      </div>
    );
  }

  it("going back returns it to the button that opened the preview", () => {
    render(<Steps />);
    expect(document.activeElement).toBe(document.body); // nothing is taken on arrival
    const opener = screen.getByRole("button", { name: "Open 1" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(document.activeElement).toBe(opener);
  });

  it("a new step puts it on the new heading", () => {
    render(<Steps />);
    const opener = screen.getByRole("button", { name: "Open 1" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Step 2" }));
  });
});
