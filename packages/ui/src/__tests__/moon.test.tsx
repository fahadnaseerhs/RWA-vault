/** The Moonlight name, its moon, and the silver palette (Screen Design Guide §1, §2). */
import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Page, layMoon, showTabIcon } from "../index.js";

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never; // jsdom has no canvas
});
afterEach(cleanup);

describe("the name", () => {
  it("is Moonlight, beside a moon that screen readers skip", () => {
    render(<Page area="Operations" network="test" title="Deploy" children={null} />);
    const name = screen.getByText(/^Moonlight/);
    expect(name.textContent).toBe("Moonlight Operations");
    expect(name.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the large moon only where a page asks for it", () => {
    const { container, rerender } = render(<Page network="t" title="Deploy" children={null} />);
    expect(container.querySelector("canvas")).toBeNull();
    rerender(<Page network="t" title="Gold registry" moon children={null} />);
    expect(container.querySelector("canvas")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("heading").textContent).toBe("Gold registry");
  });

  it("puts one moon in the browser tab", () => {
    showTabIcon();
    showTabIcon();
    const icons = document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]');
    expect(icons.length).toBe(1);
    expect(icons[0]!.href).toMatch(/^data:image\/svg\+xml,/);
  });
});

describe("the moon made of grains", () => {
  const grains = layMoon(4000);

  it("is a round disc, the same on every visit", () => {
    expect(grains).toHaveLength(4000);
    expect(layMoon(4000)).toEqual(grains);
    for (const g of grains) expect(Math.hypot(g.x - 0.5, g.y - 0.5)).toBeLessThanOrEqual(0.5);
  });

  it("is lit from the right, with a dark side that can still be seen", () => {
    const mean = (f: (x: number) => boolean) => {
      const side = grains.filter((g) => f(g.x));
      return side.reduce((s, g) => s + g.light, 0) / side.length;
    };
    expect(mean((x) => x > 0.7)).toBeGreaterThan(3 * mean((x) => x < 0.2));
    expect(Math.min(...grains.map((g) => g.light))).toBeGreaterThan(0);
  });
});

describe("the palette", () => {
  const css = readFileSync("src/styles.css", "utf8");
  it("has no gold left", () => {
    expect(css).not.toMatch(/gold/i);
  });
  it.each(["silver", "silver-bright", "silver-dim"])("%s is close to grey, a little cool", (n) => {
    const hex = css.match(new RegExp(`--q-${n}:\\s*#([0-9a-f]{6});`))![1]!;
    const [r, , b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    expect(b! - r!).toBeGreaterThanOrEqual(0);
    expect(b! - r!).toBeLessThanOrEqual(32);
  });
});
