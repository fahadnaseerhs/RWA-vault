#!/usr/bin/env node
/**
 * The signing program behind screen S1, the custodian desk (T8.6, Screens plan rules 1 to 4).
 *
 *   pnpm m3:desk [--network practice|public] [--dir <path>] [--rpc-url <url>]
 *                [--deployments <file>] [--port <n>]
 *
 * It holds the key, serves the desk's own page on 127.0.0.1 and answers nobody else: not another
 * site, not another program's page, and not without the code its window shows at start. The page
 * sends weights; it never gets the key. It sends nothing to the chain: the submitter does that.
 * The numbers, the lock and every refusal are those of `m3:custodian` (`engine.mjs`, `book.mjs`).
 */
import { randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import tls from "node:tls";
import { parseArgs } from "node:util";
import { assetRegistryAbi } from "@rwa-vault/types";
import {
  OnboardError,
  REPO_ROOT,
  assetIdOf,
  isMain,
  loadAddon,
  redactUrl,
  rpc,
} from "../onboard/lib.mjs";
import {
  CustodianError,
  EXIT,
  SIMULATED_CUSTODIAN_BANNER,
  bookPath,
  computeFineReserve,
  readAndVerifyBook,
  reconcileBookWithChain,
} from "./book.mjs";
import {
  acknowledgeSlip,
  assertOutsideRepo,
  assertValidAssetRef,
  createKey,
  fetchAttestationLogs,
  isLotKnown,
  keyFiles,
  readChainState,
  readDeployment,
  reserveNumber,
  signReserved,
  voidSlip,
} from "./engine.mjs";
import { withRpc } from "./rpc-errors.mjs";

export const CODE_HEADER = "x-desk-code";
const MAX_WRONG_CODES = 10;
const MAX_BODY = 200_000;
const MAX_BARS = 500;
const MAX_TEXT = 200;
/** No scale here reads finer; with it, no fine weight is ever rounded. */
const GROSS_RE = /^(0|[1-9]\d{0,8})(\.\d{1,4})?$/;
const FINENESS_RE = /^(0|[1-9]\d{0,3})(\.\d)?$/;

/**
 * Each network has its own folder, because a slip book is kept per lot name and a practice slip
 * must never use up a number of the public one. `keyTarget` is where the operator's side reads
 * the public key, under `contracts/` (`custodianKeyDir` in `scripts/onboard/lib.mjs`).
 */
export const NETWORKS = {
  practice: {
    chainId: 31337,
    rpcUrl: "http://127.0.0.1:8545",
    folder: ".qora-custodian-practice",
    keyTarget: ".onboard",
  },
  public: {
    chainId: 421614,
    rpcUrl: "https://sepolia-rollup.arbitrum.io/rpc",
    folder: ".qora-custodian",
    keyTarget: "script/input",
  },
};

const refuse = (code, message) => new CustodianError(code, EXIT.INPUT, message);

const text = (value) => (typeof value === "string" ? value.trim().slice(0, MAX_TEXT) : "");

/** Moves the decimal point `places` to the right: "12.4" with 4 is 124000. */
function scaled(value, places) {
  const [whole, part = ""] = value.split(".");
  return BigInt(whole + part.padEnd(places, "0"));
}

/** One bar as typed, with its gross weight in base units and its fineness per 10,000. */
export function parseBar(bar, row) {
  const wrong = (what) => refuse("InvalidBar", `Bar ${row}: ${what}`);
  const [serial, refiner] = [text(bar?.serial), text(bar?.refiner)];
  if (!serial || !refiner) throw wrong("write its serial number and its refiner.");
  const { gross, fineness } = bar;
  if (typeof gross !== "string" || !GROSS_RE.test(gross) || !scaled(gross, 4)) {
    throw wrong("the gross weight is a number of grams, with at most four decimals.");
  }
  const parts = typeof fineness === "string" && FINENESS_RE.test(fineness) && scaled(fineness, 1);
  if (!parts || parts > 10_000n) {
    throw wrong("the fineness is a number up to 1000, with at most one decimal, such as 999.9.");
  }
  const grossBase = (scaled(gross, 4) * 10n ** 14n).toString();
  return { serial, refiner, gross, fineness, grossBase, parts: Number(parts) };
}

function parseBars(bars) {
  if (!Array.isArray(bars) || bars.length > MAX_BARS) {
    throw refuse("InvalidBar", `A slip can list up to ${MAX_BARS} bars.`);
  }
  return bars.map((b, i) => parseBar(b, i + 1));
}

const fineOf = (parsed) =>
  parsed.reduce((sum, b) => sum + computeFineReserve(b.grossBase, b.parts), 0n);

function parseWeighing({ asset, bars, scale, calibrated, reason }) {
  assertValidAssetRef(asset);
  const parsed = parseBars(bars);
  const seen = new Set();
  for (const { serial, refiner } of parsed) {
    const name = `${refiner} ${serial}`.toLowerCase();
    if (seen.has(name)) throw refuse("BarTwice", `Bar ${serial} is on the list twice.`);
    seen.add(name);
  }
  const date = typeof calibrated === "string" ? calibrated : "";
  const isPast = /^\d{4}-\d{2}-\d{2}$/.test(date) && Date.parse(date) <= Date.now();
  if (parsed.length > 0 && (!text(scale) || !isPast)) {
    throw refuse("ScaleMissing", "Write the scale's name and the day it was last calibrated.");
  }
  return {
    asset,
    bars: parsed.map(({ serial, refiner, gross, fineness }) => ({
      serial,
      refiner,
      gross,
      fineness,
    })),
    scale: text(scale),
    calibrated: date,
    reason: text(reason),
    fine: fineOf(parsed),
  };
}

/** The newest slip that was not cancelled. */
function lastSlip(book) {
  const good = [...book.bySeq.values()].filter((r) =>
    ["signed", "submitted", "acknowledged"].includes(r.latestStatus),
  );
  const last = good.sort((a, b) => b.seq - a.seq)[0];
  return last && { seq: last.seq, fine: last.reserve, valuationTs: last.valuationTs };
}

/** Everything the desk's page can ask for. Nothing in it returns the private key. */
export function createDesk({
  dir,
  chainId,
  rpcUrl,
  deployments,
  contractsDir = resolve(REPO_ROOT, "contracts"),
  keyTarget,
  addon,
}) {
  assertOutsideRepo(dir);
  const { keyPath, pubPath, cfgPath } = keyFiles(dir);
  const networkFile = join(dir, "network.json");
  const lotsFile = join(dir, "lots.json");
  if (existsSync(networkFile)) {
    const mine = JSON.parse(readFileSync(networkFile, "utf8")).chainId;
    if (mine !== chainId) {
      throw new CustodianError(
        "FolderOfOtherNetwork",
        EXIT.KEY,
        `the folder ${dir} belongs to network ${mine}, not ${chainId}; its slip numbers must not be mixed`,
      );
    }
  }

  /** The book's lock stops the whole program while it waits, so its own windows take turns. */
  let turn = Promise.resolve();
  const inTurn = (work) => {
    const mine = turn.then(work);
    turn = mine.catch(() => {});
    return mine;
  };

  const reviews = new Map();
  const envelopeFile = (asset, seq) => join(dir, "envelopes", `${asset}.seq${seq}.att.json`);
  const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
  const listedLots = () => (existsSync(lotsFile) ? readJson(lotsFile) : []);
  const chainOf = (asset) => readChainState(rpcUrl, deployments, contractsDir, assetIdOf(asset));

  async function checkNetwork() {
    const got = Number(await withRpc(rpcUrl, () => rpc(rpcUrl, "eth_chainId")));
    if (got !== chainId) {
      throw refuse("WrongNetwork", `This desk is for network ${chainId}, but the node is ${got}.`);
    }
  }

  function keyState() {
    if (!existsSync(keyPath) || !existsSync(cfgPath)) return undefined;
    const hash = readJson(cfgPath).custodianKeyHash;
    const there = join(keyTarget, "custodian.json");
    const registered = existsSync(there) ? readJson(there).custodianKeyHash : undefined;
    return { hash, registered, isRegistered: registered === hash };
  }

  function knownLots() {
    const bookDir = join(dir, "book");
    const books = existsSync(bookDir)
      ? readdirSync(bookDir).flatMap((f) => (f.endsWith(".jsonl") ? f.slice(0, -6) : []))
      : [];
    return [...new Set([...listedLots(), ...books])].sort();
  }

  async function lotState(asset) {
    const chain = await chainOf(asset);
    let book;
    try {
      book = readAndVerifyBook(bookPath(dir, asset), asset);
    } catch (e) {
      if (!(e instanceof CustodianError)) throw e;
      return { asset, state: chain.state, check: e.code, open: [] };
    }
    const check = reconcileBookWithChain(book, chain);
    const last = lastSlip(book);
    const window = await withRpc(rpcUrl, () =>
      chain.client.readContract({
        address: chain.dep.assetRegistry,
        abi: assetRegistryAbi,
        functionName: "valuationWindowOf",
        args: [assetIdOf(asset)],
      }),
    );
    const cancelled = check.voidSeq !== undefined && book.bySeq.get(check.voidSeq);
    return {
      asset,
      state: chain.state,
      now: chain.chainNow,
      check: check.status,
      nextSeq: check.nextSeq,
      chainSeq: check.C,
      open: check.unpostedSeqs ?? check.reservedSeqs ?? [],
      last,
      posted: last ? check.C >= last.seq : undefined,
      validUntil: last && last.valuationTs + Number(window),
      alarm: cancelled
        ? {
            seq: check.voidSeq,
            cancelled: cancelled.reserve,
            onChain: String(
              check.voidSeq === chain.sourceSeq ? chain.sourceReserve : chain.registryReserve,
            ),
          }
        : undefined,
    };
  }

  function needReason(reason, what) {
    if (!text(reason)) throw refuse("ReasonMissing", what);
    return text(reason);
  }

  /** What the person will read before signing. Only what a review holds can be signed. */
  function keep(weighing, startedAt, shown, last) {
    if (last && last.fine !== weighing.fine.toString()) {
      needReason(
        weighing.reason,
        `The weight is not the one on slip ${last.seq}. Write the reason first.`,
      );
    }
    const id = randomUUID();
    reviews.set(id, { weighing, startedAt, shown });
    if (reviews.size > 50) reviews.delete(reviews.keys().next().value);
    return {
      id,
      asset: weighing.asset,
      seq: shown.seq,
      fine: weighing.fine.toString(),
      valuationTs: shown.valuationTs,
      bars: weighing.bars.length,
      reason: weighing.reason || undefined,
      last,
    };
  }

  const slipOf = (asset, seq, bytes) => ({
    asset,
    seq,
    name: `${asset}.seq${seq}.att.json`,
    text: bytes.toString("utf8"),
  });

  return {
    async status() {
      const out = { chainId, key: keyState(), lots: [], suggestion: undefined, problem: undefined };
      try {
        await checkNetwork();
        const ref = readDeployment(deployments, contractsDir, chainId).assetRef;
        const known = knownLots();
        if (ref && !known.includes(ref)) {
          if ((await chainOf(ref)).state !== 0) known.push(ref);
          else out.suggestion = ref;
        }
        out.lots = await Promise.all(known.map(lotState));
      } catch (e) {
        if (!isNamed(e)) throw e;
        out.problem = named(e);
      }
      return out;
    },

    async createKey() {
      const { hash } = await createKey(dir, addon);
      writeFileSync(networkFile, JSON.stringify({ chainId }) + "\n");
      return { hash };
    },

    /** Copies the public half to where the operator's side reads it. */
    registerKey({ replaces } = {}) {
      const key = keyState();
      if (!key) throw refuse("KeyMissing", "There is no signing key yet.");
      if (key.registered && !key.isRegistered && key.registered !== replaces) {
        throw refuse("OtherKeyRegistered", `Another key is registered now: ${key.registered}.`);
      }
      mkdirSync(keyTarget, { recursive: true });
      writeFileSync(join(keyTarget, "custodian.mldsa65.pub"), readFileSync(pubPath));
      writeFileSync(join(keyTarget, "custodian.json"), readFileSync(cfgPath));
      return keyState();
    },

    addLot(asset) {
      assertValidAssetRef(asset);
      const lots = listedLots();
      if (!lots.includes(asset)) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(lotsFile, JSON.stringify([...lots, asset], null, 2) + "\n");
      }
      return { lots: listedLots() };
    },

    /** For the page while the person types, so that only this program ever does the sum. */
    total: ({ bars }) => ({ fine: fineOf(parseBars(bars)).toString() }),

    async review(weighed) {
      const w = parseWeighing(weighed);
      if (!existsSync(keyPath)) throw refuse("KeyMissing", "There is no signing key yet.");
      await checkNetwork();
      const book = readAndVerifyBook(bookPath(dir, w.asset), w.asset);
      const chain = await chainOf(w.asset);
      if (!isLotKnown(dir, w.asset, chain, book)) {
        throw refuse("UnknownAsset", `${w.asset} is not on this desk's list of lots.`);
      }
      const check = reconcileBookWithChain(book, chain);
      if (!check.canSign) throw new CustodianError(check.status, EXIT.BOOK, check.reason);
      const shown = { seq: check.nextSeq, chainId, valuationTs: chain.chainNow };
      return keep(w, check.B, shown, lastSlip(book));
    },

    sign: ({ id }) =>
      inTurn(async () => {
        const review = reviews.get(id);
        if (!review) {
          throw refuse("ReviewGone", "This slip was already used or is too old. Review it again.");
        }
        reviews.delete(id);
        const { weighing: w, startedAt } = review;
        const { asset, fine: reserve } = w;
        const bPath = bookPath(dir, asset);
        await checkNetwork();
        const privateKey = readFileSync(keyPath); // before a number is taken
        const { reserved, shown } = await reserveNumber({
          bPath,
          assetRef: asset,
          reserve,
          shown: review.shown,
          startedAt,
          readChain: () => chainOf(asset),
          refuseExisting(seq) {
            if (existsSync(envelopeFile(asset, seq))) {
              throw refuse("EnvelopeAlreadyExists", `A file for slip ${seq} is already there.`);
            }
          },
        });
        if (!reserved) {
          const last = lastSlip(readAndVerifyBook(bPath, asset));
          return { signed: false, review: keep(w, startedAt, shown, last) };
        }
        // The bars stay in this folder; the slip carries only their total (AC-T8.6-4).
        mkdirSync(join(dir, "weighings"), { recursive: true });
        const { fine: _, ...kept } = w;
        writeFileSync(
          join(dir, "weighings", `${asset}.seq${shown.seq}.json`),
          JSON.stringify({ ...kept, ...shown, fine: reserve.toString() }, null, 2) + "\n",
          { flag: "wx" },
        );
        const { bytes } = await signReserved({
          addon,
          privateKey,
          bPath,
          assetRef: asset,
          reserve,
          shown,
          outPath: envelopeFile(asset, shown.seq),
          reason: w.reason || undefined,
        });
        return { signed: true, slip: slipOf(asset, shown.seq, bytes) };
      }),

    cancel: ({ asset, seq, reason }) =>
      inTurn(async () => {
        assertValidAssetRef(asset);
        const why = needReason(reason, "Write why this slip is cancelled.");
        await checkNetwork();
        const readChain = () => chainOf(asset);
        await voidSlip({
          bPath: bookPath(dir, asset),
          assetRef: asset,
          seq,
          reason: why,
          readChain,
        });
        return { cancelled: seq };
      }),

    acknowledge: ({ asset, seq, reason }) =>
      inTurn(async () => {
        assertValidAssetRef(asset);
        const why = needReason(reason, "Write what happened.");
        await checkNetwork();
        await acknowledgeSlip({
          bPath: bookPath(dir, asset),
          assetRef: asset,
          seq,
          reason: why,
          readChain: () => chainOf(asset),
        });
        return { acknowledged: seq };
      }),

    /** Every slip, newest first, each compared with what the chain recorded under its number. */
    async book(asset) {
      assertValidAssetRef(asset);
      const book = readAndVerifyBook(bookPath(dir, asset), asset);
      await checkNetwork();
      const chain = await chainOf(asset);
      const from = BigInt(chain.dep.deployBlock ?? 0);
      const logs = await fetchAttestationLogs(
        chain.client,
        chain.dep.attestationSource,
        assetIdOf(asset),
        from,
        chain.latestBlock,
      ).catch(() => undefined); // a node may refuse the search; then nothing is claimed
      const onChain = new Map(logs?.map(({ args }) => [Number(args.seq), args]));
      const markOf = (seq, hash) => {
        if (!logs) return "unchecked";
        const there = onChain.get(seq);
        if (!there) return "absent";
        return there.envelopeHash.toLowerCase() === hash.toLowerCase() ? "match" : "different";
      };
      const slips = [...book.bySeq.values()].map((r) => ({
        seq: r.seq,
        fine: r.reserve,
        valuationTs: r.valuationTs,
        status: r.latestStatus,
        reason: book.entries.findLast((e) => e.seq === r.seq && e.reason)?.reason,
        mark: markOf(r.seq, r.envelopeHash),
      }));
      for (const [seq, a] of onChain) {
        if (book.bySeq.has(seq)) continue;
        slips.push({
          seq,
          fine: String(a.reserve),
          valuationTs: Number(a.valuationTs),
          status: undefined,
          mark: "unknown",
        });
      }
      return { asset, slips: slips.sort((a, b) => b.seq - a.seq) };
    },

    /** The slip file again, for the submitter. */
    slipFile({ asset, seq }) {
      assertValidAssetRef(asset);
      const rec = readAndVerifyBook(bookPath(dir, asset), asset).bySeq.get(seq);
      if (rec && ["void", "acknowledged"].includes(rec.latestStatus)) {
        throw refuse("SlipCancelled", `Slip ${seq} was cancelled. Do not hand it over.`);
      }
      const file = envelopeFile(asset, seq);
      if (!rec || !existsSync(file))
        throw refuse("SlipMissing", `There is no file for slip ${seq}.`);
      return slipOf(asset, seq, readFileSync(file));
    },
  };
}

const isNamed = (e) => e instanceof CustodianError || e instanceof OnboardError;
/** The error's name, and its sentence without that name in front. */
const named = (e) => ({ code: e.code, message: e.message.replace(`${e.code}: `, "") });

/** Without letters and digits that look alike. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function makeCode() {
  const four = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${four()}-${four()}`;
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

const HEADERS = {
  "content-security-policy":
    "default-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self' data:; " +
    "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "cache-control": "no-store",
};

/** The desk's door. `pages` is the folder of the built screen. */
export function deskServer({ desk, code, pages }) {
  const plain = (c) => c.replace(/[^a-z0-9]/gi, "").toUpperCase();
  const right = Buffer.from(plain(code));
  let wrong = 0;

  function codeProblem(req) {
    if (wrong >= MAX_WRONG_CODES) {
      return [423, "Too many wrong codes. Start the signing program again."];
    }
    const typed = Buffer.from(plain(String(req.headers[CODE_HEADER] ?? "")));
    if (typed.length === right.length && timingSafeEqual(typed, right)) return undefined;
    if (typed.length > 0) wrong++;
    return [401, "That is not the code in the signing program's window."];
  }

  const get = {
    "/api/status": () => desk.status(),
    "/api/book": (q) => desk.book(q.get("asset")),
    "/api/slip": (q) => desk.slipFile({ asset: q.get("asset"), seq: Number(q.get("seq")) }),
  };
  const post = {
    "/api/key": () => desk.createKey(),
    "/api/register": (b) => desk.registerKey(b),
    "/api/lots": (b) => desk.addLot(b.asset),
    "/api/total": (b) => desk.total(b),
    "/api/review": (b) => desk.review(b),
    "/api/sign": (b) => desk.sign(b),
    "/api/cancel": (b) => desk.cancel(b),
    "/api/acknowledge": (b) => desk.acknowledge(b),
  };

  return createServer(async (req, res) => {
    const answer = (status, body, type = "application/json") => {
      res.writeHead(status, { ...HEADERS, "content-type": type });
      res.end(type === "application/json" ? JSON.stringify(body) : body);
    };
    try {
      const own = `127.0.0.1:${req.socket.localPort}`;
      const { host, origin } = req.headers;
      // A browser leaves `Origin` out when a page reads its own address, never when it posts.
      const known = origin === `http://${own}` || (origin === undefined && req.method === "GET");
      if (host !== own || !known) {
        return answer(403, { error: "Only the custodian desk's own page may use this." });
      }
      const [path, query] = req.url.split("?");
      if (!path.startsWith("/api/")) return servePage(pages, path, answer);

      const problem = codeProblem(req);
      if (problem) return answer(problem[0], { error: problem[1] });
      const table = req.method === "GET" ? get : req.method === "POST" ? post : {};
      if (!Object.hasOwn(table, path)) return answer(404, { error: "Unknown request." });
      if (req.method === "GET") {
        return answer(200, await get[path](new URLSearchParams(query)));
      }
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > MAX_BODY) return answer(413, { error: "Too much data." });
      }
      const body = JSON.parse(raw);
      if (typeof body !== "object" || body === null) throw new SyntaxError("not an object");
      return answer(200, await post[path](body));
    } catch (e) {
      if (isNamed(e)) {
        const { code: name, message } = named(e);
        return answer(400, { code: name, error: message });
      }
      if (e instanceof SyntaxError) return answer(400, { error: "The request is not readable." });
      console.error(`Unexpected ${e.name} in ${req.url.split("?")[0]}`);
      return answer(500, {
        error: "The signing program failed. Look at the slip book before you try again.",
      });
    }
  });
}

function servePage(pages, path, answer) {
  let file;
  try {
    file = resolve(pages, `.${path === "/" ? "/index.html" : decodeURIComponent(path)}`);
  } catch {
    return answer(400, { error: "The request is not readable." });
  }
  const type = TYPES[extname(file)];
  if (!file.startsWith(resolve(pages) + sep) || !type || !existsSync(file)) {
    return answer(404, { error: "There is no such page." });
  }
  return answer(200, readFileSync(file), type);
}

/** Virus scanners on Windows answer with their own certificate, which only the system knows. */
function trustSystemCertificates() {
  if (!tls.setDefaultCACertificates) return;
  tls.setDefaultCACertificates([
    ...tls.getCACertificates("default"),
    ...tls.getCACertificates("system"),
  ]);
}

export function start(argv, env = process.env) {
  const { values } = parseArgs({
    args: argv.filter((a) => a !== "--"),
    options: {
      network: { type: "string", default: "practice" },
      dir: { type: "string" },
      "rpc-url": { type: "string" },
      deployments: { type: "string" },
      port: { type: "string", default: "5175" },
    },
  });
  const network = Object.hasOwn(NETWORKS, values.network) ? NETWORKS[values.network] : undefined;
  if (!network) throw refuse("UnknownNetwork", "--network is practice or public.");
  const pages = resolve(REPO_ROOT, "apps/custodian-desk/dist/web");
  if (!existsSync(join(pages, "index.html"))) {
    throw refuse("PageMissing", "The screen is not built. Start it with `pnpm m3:desk`.");
  }
  trustSystemCertificates();
  const contractsDir = resolve(REPO_ROOT, "contracts");
  const dir = resolve(values.dir ?? env.M3_CUSTODIAN_DIR ?? join(homedir(), network.folder));
  const rpcUrl = values["rpc-url"] ?? network.rpcUrl;
  const desk = createDesk({
    dir,
    chainId: network.chainId,
    rpcUrl,
    deployments: values.deployments,
    contractsDir,
    keyTarget: join(contractsDir, network.keyTarget),
    addon: loadAddon(env.PQ_CORE_ADDON),
  });
  const code = makeCode();
  const server = deskServer({ desk, code, pages });
  server.on("error", (e) => {
    console.error(
      e.code === "EADDRINUSE"
        ? `Port ${values.port} is in use. Is the desk already open? Otherwise add --port 5176.`
        : `The desk could not start: ${e.code}`,
    );
    process.exitCode = EXIT.INPUT;
  });
  server.listen(Number(values.port), "127.0.0.1", () => {
    console.log(SIMULATED_CUSTODIAN_BANNER);
    console.log(`Network:  ${network.chainId} (${values.network}), read from ${redactUrl(rpcUrl)}`);
    console.log(`Folder:   ${dir}`);
    if (process.platform === "win32") {
      console.log("          Keep it for your own Windows account only; it holds the signing key.");
    }
    console.log(`Open:     http://127.0.0.1:${server.address().port}`);
    console.log(`Code:     ${code}   (new each time this program starts)`);
    console.log("Leave this window open while you use the desk. Ctrl+C stops it.");
  });
  return server;
}

if (isMain(import.meta.url)) {
  try {
    start(process.argv.slice(2));
  } catch (e) {
    if (!isNamed(e) && !String(e.code).startsWith("ERR_PARSE_ARGS")) throw e;
    console.error(e.message);
    process.exitCode = e.exitCode ?? EXIT.INPUT;
  }
}
