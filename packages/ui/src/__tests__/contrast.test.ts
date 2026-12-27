/** AC-UI-2: every text colour has at least 4.5:1 against what it is written on. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/styles.css", "utf8");
const colour = Object.fromEntries(
  [...css.matchAll(/--q-([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]),
);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("AC-UI-2: contrast", () => {
  it("measures correctly", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  it.each(["text", "text-second", "silver", "live", "pending", "frozen", "warning", "error"])(
    "%s on the background is at least 4.5:1",
    (name) => {
      expect(contrast(colour[name]!, colour["background"]!)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(["silver", "silver-bright"])(
    "the main button's words on %s are at least 4.5:1",
    (name) => {
      expect(contrast(colour["background"]!, colour[name]!)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("edges of controls are at least 3:1", () => {
    expect(contrast(colour["edge"]!, colour["background"]!)).toBeGreaterThanOrEqual(3);
  });

  it("does not use a faint colour for words", () => {
    expect(css).not.toMatch(/[^-]color:\s*var\(--q-(?:line|edge|silver-dim)\)/);
  });
});
