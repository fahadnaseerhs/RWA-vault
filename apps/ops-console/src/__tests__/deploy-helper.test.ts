// @vitest-environment node
/** T5.4 rules 6, 8 and 9: the helper that writes the addresses file, on a copy of the folders. */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getAddress, type Address } from "viem";
import { createServer as createVite } from "vite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deployHelper, helperHandler, helperStatus, saveDeployment } from "../deploy/helper.js";
import {
  HELPER_HEADER,
  codeFingerprint,
  deploymentFile,
  pageCode,
  type DeploymentFile,
} from "../deploy/helper-client.js";
import { DEFAULT_NAMES, TX_STEPS, isCreate, makePlan, type Addresses } from "../deploy/plan.js";
import { deploymentFor, type Deployment } from "../onboarding/deployments.js";

const repo = join(process.cwd(), "../..");
const at = (n: number) => getAddress(`0x${n.toString(16).padStart(40, "0")}`);

function file(chainId = 31337, first = 100): DeploymentFile {
  const form = {
    agent: at(1),
    submitter: at(2),
    kyc: at(3),
    owner1: at(4),
    owner2: at(5),
    owner3: at(6),
    investor: at(7),
    ...DEFAULT_NAMES,
  };
  const addresses = Object.fromEntries(
    TX_STEPS.filter(isCreate).map((s, i) => [s, at(first + i)]),
  ) as Record<string, Address> as Addresses;
  return deploymentFile(makePlan(form, chainId, 1n), addresses, 12);
}

let root: string;
let dirty = "";
const git = (...args: string[]) => (args[0] === "status" ? dirty : "abc123");
const dir = () => join(root, "contracts/deployments");
const saved = (name: string) => JSON.parse(readFileSync(join(dir(), name), "utf8")) as Deployment;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "qora-helper-"));
  dirty = "";
  mkdirSync(dir(), { recursive: true });
  mkdirSync(join(root, "packages/types/src/abis"), { recursive: true });
  writeFileSync(
    join(root, "packages/types/src/abis/Token.ts"),
    'export const tokenBytecode =\n  "0x6001" as const;\n',
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("the file", () => {
  it("has the fields of DeployM3._writeDeployment, sorted, and the console finds it", () => {
    expect(saveDeployment(root, file(), git)).toBe("contracts/deployments/31337.json");
    const text = readFileSync(join(dir(), "31337.json"), "utf8");
    const keys = Object.keys(JSON.parse(text) as object);
    const script = readFileSync(join(repo, "contracts/script/DeployM3.s.sol"), "utf8");
    const written = [...script.matchAll(/vm\.serialize\w+\(k, "(\w+)"/g)].map((m) => m[1]!);
    expect(keys).toEqual([...written].sort());
    expect(text.endsWith("}")).toBe(true);
    const d = deploymentFor(31337, { a: saved("31337.json") });
    expect(d).toMatchObject({ owner: at(100), deployBlock: 12, assetRef: "gold-lot-002" });
  });

  it("writes checksummed addresses, as the script does", () => {
    const mixed = getAddress("0x70997970c51812dc3a010c7d01b50e0d17dc79c8");
    saveDeployment(root, { ...file(), agent: mixed.toLowerCase() }, git);
    expect(saved("31337.json").agent).toBe(mixed);
  });

  it("keeps the earlier deployment in the archive, never over it", () => {
    for (const first of [100, 200, 300]) saveDeployment(root, file(31337, first), git);
    saveDeployment(root, file(31337, 300), git); // the same one again moves nothing
    saveDeployment(root, file(31337, 100), git);
    expect(saved("31337.json").token).toBe(at(109));
    expect(readdirSync(join(dir(), "archive"))).toHaveLength(3);
    saveDeployment(root, file(31337, 200), git); // 100 a second time: both are kept
    expect(readdirSync(join(dir(), "archive"))).toHaveLength(4);
    expect(helperStatus(root, git).lots["31337"]).toHaveLength(5);
  });

  it("refuses anything else, and writes nothing", () => {
    const { token: _, ...missing } = file();
    for (const bad of [
      null,
      missing,
      { ...file(), extra: 1 },
      { ...file(), chainId: 42161 },
      { ...file(), chainId: "../../x" },
      { ...file(), token: "0x12" },
      { ...file(), token: at(0) },
      { ...file(), assetRef: "../x" },
      { ...file(), deployBlock: -1 },
    ]) {
      expect(() => saveDeployment(root, bad, git)).toThrow(/Nothing was written/);
    }
    expect(readdirSync(dir())).toEqual([]);
  });

  it("records uncommitted contracts on practice, and refuses them in public", () => {
    dirty = " M contracts/src/tokens/Token.sol";
    saveDeployment(root, file(), git);
    expect(JSON.parse(readFileSync(join(dir(), "31337.json"), "utf8"))).toMatchObject({
      gitCommit: "abc123-dirty",
    });
    expect(() => saveDeployment(root, file(421614), git)).toThrow(/not committed/);
    dirty = "";
    saveDeployment(root, file(421614), git);
    expect(saved("421614.json")).toMatchObject({ gitCommit: "abc123" });
  });
});

it("DBG-27: the running server sees an addresses file that is new", async () => {
  const server = await createVite({
    configFile: false,
    root: join(repo, "apps/ops-console"),
    logLevel: "silent",
    plugins: [deployHelper(root)],
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const seen = new Promise<string>((r) => server.watcher.on("add", r));
    await new Promise((r) => setTimeout(r, 500)); // the watcher starts
    saveDeployment(root, file(421614), git);
    expect((await seen).replaceAll("\\", "/")).toMatch(/deployments\/421614\.json/);
  } finally {
    await server.close();
  }
});

it("rule 6: the code in the page is the code in the project folder", () => {
  expect(helperStatus(repo, git).code).toBe(pageCode());
  expect(helperStatus(root, git).code).toBe(codeFingerprint({ tokenBytecode: "0x6001" }));
});

describe("who may ask", () => {
  let server: Server;
  let port: number;
  beforeEach(async () => {
    server = createServer((q, s) => void helperHandler(root, git)(q, s));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as AddressInfo).port;
  });
  afterEach(() => server.close());

  const ask = (headers: Record<string, string>, method = "GET", path = "/status", body = "") =>
    new Promise<{ code: number; body: string }>((done, fail) => {
      const q = request({ port, host: "127.0.0.1", path, method, headers }, (s) => {
        let text = "";
        s.on("data", (c: Buffer) => (text += c.toString()));
        s.on("end", () => done({ code: s.statusCode ?? 0, body: text }));
      });
      q.on("error", fail);
      q.end(body);
    });

  it("only the page itself, on this computer", async () => {
    const good = { host: `localhost:${port}`, [HELPER_HEADER]: "1" };
    expect((await ask(good)).code).toBe(200);
    expect((await ask({ ...good, origin: `http://localhost:${port}` })).code).toBe(200);
    expect((await ask({ ...good, origin: "https://evil.example" })).code).toBe(403);
    expect((await ask({ ...good, host: "evil.example" })).code).toBe(403);
    expect((await ask({ host: `localhost:${port}` })).code).toBe(403);
  });

  it("saves through the server, and answers a refusal in words", async () => {
    const h = { host: `localhost:${port}`, [HELPER_HEADER]: "1" };
    expect((await ask(h, "POST", "/save", JSON.stringify(file()))).body).toContain("31337.json");
    const bad = await ask(h, "POST", "/save", "{}");
    expect(bad.code).toBe(400);
    expect(bad.body).toContain("not complete");
    expect((await ask(h, "GET", "/other")).code).toBe(404);
  });
});
