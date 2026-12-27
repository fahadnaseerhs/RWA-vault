/**
 * The local helper of the Deploy screen (T5.4 rule 8). A web page cannot write files, so Vite
 * runs this next to the page: it says which commit the contracts are at, and writes
 * `contracts/deployments/<chainid>.json` in the format of `DeployM3._writeDeployment`.
 *
 * It answers this computer only, and only the page itself: another site open in the same
 * browser is refused by the Host, Origin and header checks. Runs in Node, never in the page.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import type { Plugin } from "vite";
import { getAddress, isAddress, zeroAddress } from "viem";
import { HELPER_HEADER, HELPER_PATH, codeFingerprint, type HelperStatus } from "./helper-client.js";

const ALLOWED_CHAINS = [31337, 421614];
const PUBLIC_CHAIN = 421614;
const ADDRESSES = [
  "agent",
  "assetLiveModule",
  "assetRegistry",
  "attestationSource",
  "claimTopicsRegistry",
  "compliance",
  "identityRegistry",
  "identityRegistryStorage",
  "kycIssuer",
  "owner",
  "submitter",
  "token",
  "trustedIssuersRegistry",
];
const FIELDS = [...ADDRESSES, "assetRef", "chainId", "deployBlock", "valuationWindow"].sort();

/** What decides the code that is deployed. */
const CONTRACT_PATHS = [
  "contracts/src",
  "contracts/lib",
  "contracts/script",
  "contracts/foundry.toml",
  "contracts/foundry.lock",
  "contracts/remappings.txt",
  "packages/types/src/abis",
];

type Git = (...args: string[]) => string;
const realGit =
  (root: string): Git =>
  (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

export class Refused extends Error {}

export function helperStatus(root: string, git: Git = realGit(root)): HelperStatus {
  const abis = join(root, "packages/types/src/abis");
  const code: Record<string, string> = {};
  for (const f of readdirSync(abis)) {
    const m = /export const (\w+Bytecode) =\s*"(0x[0-9a-f]*)"/.exec(
      readFileSync(join(abis, f), "utf8"),
    );
    if (m) code[m[1]!] = m[2]!;
  }
  return {
    commit: git("rev-parse", "HEAD"),
    clean: git("status", "--porcelain", "--", ...CONTRACT_PATHS) === "",
    code: codeFingerprint(code),
    lots: usedLots(root),
  };
}

function usedLots(root: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const dir of ["contracts/deployments", "contracts/deployments/archive"]) {
    const at = join(root, dir);
    if (!existsSync(at)) continue;
    for (const f of readdirSync(at)) {
      if (!/^\d+(-0x[0-9a-fA-F]+(-\d+)?)?\.json$/.test(f)) continue;
      const d = JSON.parse(readFileSync(join(at, f), "utf8")) as Record<string, unknown>;
      (out[String(d.chainId)] ??= []).push(String(d.assetRef));
    }
  }
  return out;
}

/**
 * Checks and writes the addresses; answers with the path. An earlier deployment on the same
 * chain is moved to `archive/`, never overwritten (rule 9).
 */
export function saveDeployment(root: string, body: unknown, git: Git = realGit(root)): string {
  const d: Record<string, unknown> = typeof body === "object" ? { ...body } : {};
  if (JSON.stringify(Object.keys(d).sort()) !== JSON.stringify(FIELDS)) {
    throw new Refused("The addresses are not complete. Nothing was written.");
  }
  if (!ALLOWED_CHAINS.includes(d.chainId as number)) {
    throw new Refused("Only 31337 and 421614 can be saved. Nothing was written.");
  }
  for (const k of ADDRESSES) {
    if (typeof d[k] !== "string" || !isAddress(d[k]) || d[k] === zeroAddress) {
      throw new Refused(`${k} is not an address. Nothing was written.`);
    }
  }
  if (typeof d.assetRef !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.assetRef)) {
    throw new Refused("The lot name is not valid. Nothing was written.");
  }
  for (const k of ["deployBlock", "valuationWindow"]) {
    if (!Number.isSafeInteger(d[k]) || (d[k] as number) < 0) {
      throw new Refused(`${k} is not a number. Nothing was written.`);
    }
  }
  const { commit, clean } = helperStatus(root, git);
  if (!clean && d.chainId === PUBLIC_CHAIN) {
    throw new Refused("The contracts have changes that are not committed. Nothing was written.");
  }

  for (const k of ADDRESSES) d[k] = getAddress(d[k] as string);
  const file: Record<string, unknown> = { ...d, gitCommit: clean ? commit : `${commit}-dirty` };
  // Sorted keys and no last newline, as `vm.writeJson` writes it.
  const sorted = Object.fromEntries(
    Object.keys(file)
      .sort()
      .map((k) => [k, file[k]]),
  );
  const dir = join(root, "contracts/deployments");
  const path = join(dir, `${d.chainId}.json`);
  writeFileSync(`${path}.new`, JSON.stringify(sorted, null, 2));
  if (existsSync(path)) {
    const old = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    if (String(old.token).toLowerCase() !== String(d.token).toLowerCase()) {
      mkdirSync(join(dir, "archive"), { recursive: true });
      renameSync(path, freeName(join(dir, "archive", `${d.chainId}-${old.token}`)));
    }
  }
  renameSync(`${path}.new`, path);
  return `contracts/deployments/${d.chainId}.json`;
}

/** A restarted practice chain can give the same token address twice; keep both files. */
function freeName(base: string): string {
  let path = `${base}.json`;
  for (let n = 2; existsSync(path); n++) path = `${base}-${n}.json`;
  return path;
}

const LOCAL_NAME = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const LOCAL_ADDRESS = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

/** Only this computer, and only the page this server serves. */
export function isOwnPage(req: Pick<IncomingMessage, "headers" | "socket">): boolean {
  const { host = "", origin } = req.headers;
  return (
    LOCAL_ADDRESS.includes(req.socket.remoteAddress ?? "") &&
    LOCAL_NAME.test(host) &&
    (origin === undefined || origin === `http://${host}`) &&
    req.headers[HELPER_HEADER] === "1"
  );
}

export function helperHandler(root: string, git: Git = realGit(root)) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const answer = (code: number, body: unknown) => {
      res.statusCode = code;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    };
    if (!isOwnPage(req)) return answer(403, { error: "Only the Deploy screen may use this." });
    try {
      // Vite removes the mount path, so the rest is "/status" or "/save".
      if (req.method === "GET" && req.url === "/status") {
        return answer(200, helperStatus(root, git));
      }
      if (req.method === "POST" && req.url === "/save") {
        let text = "";
        for await (const chunk of req) {
          text += chunk;
          if (text.length > 20_000) return answer(413, { error: "Too much data." });
        }
        return answer(200, { path: saveDeployment(root, JSON.parse(text), git) });
      }
      return answer(404, { error: "Unknown request." });
    } catch (e) {
      const refused = e instanceof Refused || e instanceof SyntaxError;
      return answer(refused ? 400 : 500, { error: (e as Error).message });
    }
  };
}

export function deployHelper(root: string): Plugin {
  const handler = helperHandler(root);
  return {
    name: "qora-deploy-helper",
    configureServer(server) {
      // Outside the app's folder, so without this a new file is not seen until a restart.
      server.watcher.add(join(root, "contracts/deployments"));
      // The custodian desk registers its key while this page may be open.
      server.watcher.add(join(root, "contracts/script/input"));
      server.watcher.add(join(root, "contracts/.onboard"));
      server.middlewares.use(HELPER_PATH, handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(HELPER_PATH, handler);
    },
  };
}
