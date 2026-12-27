/** The page's side of the local helper (`helper.ts`): what was built, and saving the file. */
import * as types from "@rwa-vault/types";
import { keccak256, toHex, type Address } from "viem";
import type { Addresses, Plan } from "./plan.js";

export const HELPER_PATH = "/__deploy";
/** A page of another site cannot send this without the browser asking us first. */
export const HELPER_HEADER = "x-qora-deploy";

export interface HelperStatus {
  readonly commit: string;
  /** No uncommitted change in the contracts or in the code generated from them. */
  readonly clean: boolean;
  /** Fingerprint of the contract code on disk. */
  readonly code: string;
  /** Lot names already used, by chain, the archive included. */
  readonly lots: Readonly<Record<string, readonly string[]>>;
}

/** The fields of `DeployM3._writeDeployment`; the helper adds `gitCommit`. */
export interface DeploymentFile extends Omit<Addresses, "safe"> {
  readonly chainId: number;
  readonly deployBlock: number;
  readonly owner: Address;
  readonly agent: Address;
  readonly submitter: Address;
  readonly assetRef: string;
  readonly valuationWindow: number;
}

export function deploymentFile(p: Plan, a: Addresses, deployBlock: number): DeploymentFile {
  const { safe, ...contracts } = a;
  return {
    ...contracts,
    chainId: p.chainId,
    deployBlock,
    owner: safe,
    agent: p.agent,
    submitter: p.submitter,
    assetRef: p.lot,
    valuationWindow: p.valuationWindow,
  };
}

/** One fingerprint of the contract code, the same for the page and the files on disk. */
export function codeFingerprint(bytecodes: Readonly<Record<string, string>>): string {
  const names = Object.keys(bytecodes).sort();
  return keccak256(toHex(names.map((n) => `${n}=${bytecodes[n]}`).join("\n")));
}

/** Of the code inside this page. */
export const pageCode = (): string =>
  codeFingerprint(
    Object.fromEntries(
      Object.entries(types).flatMap(([n, v]) =>
        n.endsWith("Bytecode") && typeof v === "string" ? [[n, v]] : [],
      ),
    ),
  );

export interface DeployHelper {
  status(): Promise<HelperStatus | undefined>;
  /** Why a public deployment must not start now, or undefined (T5.4 rule 6). */
  publicProblem(): Promise<string | undefined>;
  /** Writes the addresses and answers with the file's path. */
  save(file: DeploymentFile): Promise<string>;
}

export const NO_HELPER =
  "The local helper does not answer. Start this page with: pnpm --filter @rwa-vault/ops-console dev";
export const OLD_PAGE =
  "This page holds older contract code than the project folder. Build the types package and load the page again.";
export const DIRTY =
  "The contracts have changes that are not committed. Commit them before a public deployment.";

export function helperClient(fetcher: typeof fetch = (...a) => fetch(...a)): DeployHelper {
  const headers = { "content-type": "application/json", [HELPER_HEADER]: "1" };
  const status = async (): Promise<HelperStatus | undefined> => {
    const r = await fetcher(`${HELPER_PATH}/status`, { headers }).catch(() => undefined);
    // Without the helper a server may answer with the page itself.
    if (!r?.ok || !r.headers.get("content-type")?.includes("json")) return undefined;
    return (await r.json()) as HelperStatus;
  };
  return {
    status,
    async publicProblem() {
      const s = await status();
      if (!s) return NO_HELPER;
      if (s.code !== pageCode()) return OLD_PAGE;
      return s.clean ? undefined : DIRTY;
    },
    async save(file) {
      const r = await fetcher(`${HELPER_PATH}/save`, {
        method: "POST",
        headers,
        body: JSON.stringify(file),
      }).catch(() => undefined);
      if (!r || !r.headers.get("content-type")?.includes("json")) throw new Error(NO_HELPER);
      const answer = (await r.json()) as { path?: string; error?: string };
      if (!r.ok || !answer.path) throw new Error(answer.error ?? NO_HELPER);
      return answer.path;
    },
  };
}
