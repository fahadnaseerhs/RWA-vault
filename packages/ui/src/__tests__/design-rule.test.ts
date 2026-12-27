/**
 * AC-UI-1: no colour or font is written outside packages/ui. Reads every source file of every
 * app, and proves on samples that the rule catches what it should.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// vitest runs from packages/ui.
const APPS = join(process.cwd(), "../../apps");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    if (["node_modules", "dist", "__tests__"].includes(f)) return [];
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(tsx?|jsx?|css|html|svg)$/.test(f) ? [p] : [];
  });
}

const PAINTED =
  "color|background|background-color|border(?:-\\w+)*|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|accent-color|caret-color";

const RULES: [string, RegExp][] = [
  ["a hex colour", /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b(?![\w-])/i],
  ["a colour function", /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(/i],
  ["a gradient", /-gradient\(/i],
  ["a font", /\bfont-family\b|\bfontFamily\b|@font-face|fonts\.(?:googleapis|gstatic)/i],
  ["a font shorthand", /(?:^|[;{\s])font\s*:/im],
  [
    "a named colour",
    new RegExp(
      `(?:^|[;{\\s"'])(?:${PAINTED})["']?\\s*:\\s*["']?[^;}\\n]*\\b(?:black|white|gr[ae]y|silver|gold|red|green|blue|yellow|orange|amber|purple|pink|brown|navy|teal)\\b(?!\\))`,
      "im",
    ),
  ],
];

/** Comments may talk about colours; `var(--q-…)` is how an app is meant to use them. */
const code = (s: string) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/var\(--q-[\w-]+\)/g, "VAR");

const broken = (s: string) => RULES.filter(([, r]) => r.test(code(s))).map(([name]) => name);

describe("AC-UI-1: colours and fonts live in packages/ui only", () => {
  const all = files(APPS);

  it("reads the apps", () => {
    expect(existsSync(join(APPS, "ops-console/index.html"))).toBe(true);
    expect(all.length).toBeGreaterThan(10);
  });

  it.each(all.map((f) => [relative(APPS, f), f]))("%s", (_name, f) => {
    expect(broken(readFileSync(f, "utf8"))).toEqual([]);
  });

  it.each([
    ["a { color: #fff; }", "a hex colour"],
    ["const c = '#d9b14a';", "a hex colour"],
    ["a { background: rgb(0 0 0); }", "a colour function"],
    ["a { background: linear-gradient(VAR, VAR); }", "a gradient"],
    ["a { font-family: Arial; }", "a font"],
    ["a { font: 1rem serif; }", "a font shorthand"],
    ["a { border: 1px solid grey; }", "a named colour"],
    ["<p style={{ color: 'red' }} />", "a named colour"],
  ])("catches %s", (sample, name) => {
    expect(broken(sample)).toContain(name);
  });

  it.each([
    "a { color: var(--q-silver); border-top: 1px solid var(--q-line); }",
    "a { background: transparent; color: inherit; }",
    "const lot = 'gold-lot-002';",
    '<a href="#lots">Lots</a>',
  ])("allows %s", (sample) => {
    expect(broken(sample)).toEqual([]);
  });
});
