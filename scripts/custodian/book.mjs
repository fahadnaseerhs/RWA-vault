/**
 * T8.5 pure slip-book module (`Specs/T8 - Custodian Attestation Portal Spec.md` §6–§7).
 *
 * One append-only JSONL file per asset on the custodian's side. Each line carries `prevHash`,
 * the keccak256 hash of the previous raw line, so any edit, deletion, or reordering is detected
 * on the next read. Status changes are appended as new lines referencing the same `seq` and
 * `envelopeHash` — never edited in place.
 *
 * The life of a number (T8.5 spec §3.2, stage 1):
 *   reserved → signed → submitted, or → void, and void → acknowledged when the cancelled slip was
 *   posted anyway (Q35). `reserved` is written before signing, with a zero `envelopeHash`; the
 *   `signed` line for the same `seq` fills it in. Books from before stage 1 start at `signed`.
 *
 * `seq` counts attestations per asset, starts at 1 (T0.7 §4.1), and is explicitly NOT M2's
 * envelope nonce.
 */
import {
  closeSync,
  existsSync,
  fstatSync,
  fsyncSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { keccak256, toBytes } from "viem";
import { acquireBookLock } from "./book-lock.mjs";
import { CustodianError, EXIT } from "./errors.mjs";

export { CustodianError, EXIT };

export const ZERO_HASH = "0x" + "00".repeat(32);

export const SIMULATED_CUSTODIAN_BANNER = "SIMULATED CUSTODIAN (MS1) — NOT INDEPENDENTLY VERIFIED";

const UINT256_MAX = (1n << 256n) - 1n;
const UINT_RE = /^(0|[1-9][0-9]*)$/;
const HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const VALID_STATUSES = new Set(["reserved", "signed", "submitted", "void", "acknowledged"]);

/**
 * Computes fine reserve in base units: floor(grossWeight * fineness / 10000).
 * Allows "0" (§7: "Reserve is zero: Allowed"). Fails closed on invalid fineness (T0.7 §6).
 *
 * @param {string} grossWeightStr base-10 non-negative integer string (<= 2^256 - 1)
 * @param {number} fineness integer in 1..10000 (parts per 10,000)
 * @returns {bigint}
 */
export function computeFineReserve(grossWeightStr, fineness) {
  if (typeof grossWeightStr !== "string" || !UINT_RE.test(grossWeightStr)) {
    throw new CustodianError(
      "InvalidGrossWeight",
      EXIT.INPUT,
      "gross weight must be a base-10 non-negative integer string with no leading zeros or decimals",
    );
  }
  const gross = BigInt(grossWeightStr);
  if (gross > UINT256_MAX) {
    throw new CustodianError(
      "InvalidGrossWeight",
      EXIT.INPUT,
      "gross weight must not exceed uint256 max (2^256 - 1)",
    );
  }
  if (!Number.isInteger(fineness) || fineness < 1 || fineness > 10000) {
    throw new CustodianError(
      "InvalidFineness",
      EXIT.INPUT,
      "fineness must be an integer from 1 to 10000 (parts per 10,000; 999.9 fine = 9999)",
    );
  }
  return (gross * BigInt(fineness)) / 10000n;
}

/**
 * Keccak-256 hash of a raw JSONL line (without trailing newline).
 * @param {string} rawLine
 * @returns {`0x${string}`}
 */
export function lineHash(rawLine) {
  return keccak256(toBytes(rawLine));
}

/**
 * Canonical slip-book file path for an asset inside the custodian directory.
 * @param {string} dir
 * @param {string} assetRef
 * @returns {string}
 */
export function bookPath(dir, assetRef) {
  return resolve(dir, "book", `${assetRef}.jsonl`);
}

function integrityError(lineNo, problem) {
  return new CustodianError("BookIntegrityError", EXIT.BOOK, `line ${lineNo}: ${problem}`);
}

/** What is wrong with the fields of one book line, or undefined. */
function fieldProblem(entry, expectedAssetRef) {
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
    return `entry must be a JSON object`;
  }

  for (const field of [
    "seq",
    "assetRef",
    "reserve",
    "valuationTs",
    "envelopeHash",
    "prevHash",
    "status",
  ]) {
    if (!Object.hasOwn(entry, field)) {
      return `missing required field "${field}"`;
    }
  }

  if (entry.assetRef !== expectedAssetRef) {
    return `assetRef "${entry.assetRef}" does not match expected "${expectedAssetRef}"`;
  }

  if (typeof entry.prevHash !== "string" || !HASH_RE.test(entry.prevHash)) {
    return `prevHash must be a 0x-prefixed 32-byte hex string`;
  }

  if (!Number.isSafeInteger(entry.seq) || entry.seq < 1) {
    return `seq must be a positive integer (>= 1)`;
  }

  if (typeof entry.reserve !== "string" || !UINT_RE.test(entry.reserve)) {
    return `reserve must be a base-10 non-negative integer string`;
  }
  if (BigInt(entry.reserve) > UINT256_MAX) {
    return `reserve exceeds uint256 max`;
  }

  if (!Number.isSafeInteger(entry.valuationTs) || entry.valuationTs <= 0) {
    return `valuationTs must be a positive Unix timestamp integer`;
  }

  if (typeof entry.envelopeHash !== "string" || !HASH_RE.test(entry.envelopeHash)) {
    return `envelopeHash must be a 0x-prefixed 32-byte hex string`;
  }

  if (!VALID_STATUSES.has(entry.status)) {
    return `invalid status "${entry.status}" (expected ${[...VALID_STATUSES].join(", ")})`;
  }
  return undefined;
}

/**
 * Why `entry` may not follow what the book already says about its `seq`, or undefined.
 * The one rule used both to read a book and to refuse an append.
 *
 * @param {object} entry
 * @param {{ latestStatus: string, envelopeHash: string, reserve: string, valuationTs: number } | undefined} existing
 * @param {number} highestSeq
 */
function transitionProblem(entry, existing, highestSeq) {
  const { seq, status } = entry;
  const isZero = entry.envelopeHash.toLowerCase() === ZERO_HASH;
  if (status === "reserved" || (status === "signed" && existing?.latestStatus !== "reserved")) {
    if (seq <= highestSeq) {
      return `${status} seq ${seq} must be strictly greater than previous highest seq ${highestSeq}`;
    }
    if (status === "reserved" && !isZero)
      return `reserved seq ${seq} must have a zero envelopeHash`;
    return undefined;
  }
  if (!existing) {
    // A rebuilt book starts directly with "submitted" entries (from AttestationSubmitted logs).
    if (status === "submitted" && seq > highestSeq) return undefined;
    return `status "${status}" references unknown seq ${seq}`;
  }
  if (existing.latestStatus === "reserved" && status !== "void") {
    if (status !== "signed") return `reserved seq ${seq} can only be signed or voided`;
    if (isZero) return `signed seq ${seq} must have an envelopeHash`;
    if (entry.reserve !== existing.reserve || entry.valuationTs !== existing.valuationTs) {
      return `signed seq ${seq} differs from what was reserved`;
    }
    return undefined;
  }
  if (existing.envelopeHash.toLowerCase() !== entry.envelopeHash.toLowerCase()) {
    return `envelopeHash for seq ${seq} does not match earlier entry (possible key incident)`;
  }
  if (existing.latestStatus === "acknowledged") return `seq ${seq} is already acknowledged`;
  if (status === "acknowledged") {
    if (existing.latestStatus !== "void")
      return `only a void slip can be acknowledged (seq ${seq})`;
    if (typeof entry.reason !== "string" || entry.reason.trim() === "") {
      return `acknowledging seq ${seq} requires a reason`;
    }
  }
  return undefined;
}

/**
 * Reads and verifies the entire hash-chained slip book for `expectedAssetRef`.
 * Throws `CustodianError("BookIntegrityError", EXIT.BOOK, ...)` naming the line number
 * on any parse failure, missing/invalid field, broken `prevHash`, wrong asset, or illegal
 * sequence/status transition.
 *
 * @param {string} filePath
 * @param {string} expectedAssetRef
 */
export function readAndVerifyBook(filePath, expectedAssetRef) {
  if (!existsSync(filePath)) {
    return {
      exists: false,
      entries: [],
      endsWithNewline: true,
      lastHash: ZERO_HASH,
      highestSeq: 0,
      bySeq: new Map(),
    };
  }
  const content = readFileSync(filePath, "utf8");
  if (content.length === 0) {
    return {
      exists: true,
      entries: [],
      endsWithNewline: true,
      lastHash: ZERO_HASH,
      highestSeq: 0,
      bySeq: new Map(),
    };
  }

  // Split strictly on LF without normalizing line endings so any byte change (including CRLF) is hashed as-is.
  const withoutTrailing = content.endsWith("\n") ? content.slice(0, -1) : content;
  const rawLines = withoutTrailing.split("\n");

  const entries = [];
  const bySeq = new Map();
  let prevHash = ZERO_HASH;
  let highestSeq = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    const rawLine = rawLines[i];
    if (rawLine.length === 0) {
      throw new CustodianError(
        "BookIntegrityError",
        EXIT.BOOK,
        `line ${lineNo}: unexpected blank line in slip book`,
      );
    }

    let entry;
    try {
      entry = JSON.parse(rawLine);
    } catch (e) {
      throw new CustodianError(
        "BookIntegrityError",
        EXIT.BOOK,
        `line ${lineNo}: invalid JSON (${e.message})`,
      );
    }

    const problem = fieldProblem(entry, expectedAssetRef);
    if (problem) throw integrityError(lineNo, problem);

    if (entry.prevHash.toLowerCase() !== prevHash.toLowerCase()) {
      throw new CustodianError(
        "BookIntegrityError",
        EXIT.BOOK,
        `line ${lineNo}: prevHash mismatch (expected ${prevHash}, got ${entry.prevHash}) — book may have been edited or had a line deleted/reordered`,
      );
    }

    const illegal = transitionProblem(entry, bySeq.get(entry.seq), highestSeq);
    if (illegal) throw integrityError(lineNo, illegal);
    const existing = bySeq.get(entry.seq);
    if (existing) {
      existing.latestStatus = entry.status;
      existing.envelopeHash = entry.envelopeHash; // changes only when `signed` fills in `reserved`
    } else {
      highestSeq = entry.seq;
      bySeq.set(entry.seq, { ...entry, latestStatus: entry.status });
    }

    entries.push(entry);
    prevHash = lineHash(rawLine);
  }

  return {
    exists: true,
    entries,
    endsWithNewline: content.endsWith("\n"),
    lastHash: prevHash,
    highestSeq,
    bySeq,
  };
}

/** Appends `text` and forces it to disk before returning; a failed write leaves no half line. */
function appendDurably(filePath, text) {
  const isNew = !existsSync(filePath);
  const fd = openSync(filePath, "a+");
  const before = fstatSync(fd).size;
  try {
    const bytes = Buffer.from(text, "utf8");
    if (writeSync(fd, bytes) !== bytes.length) throw new Error("the line was only partly written");
    fsyncSync(fd);
  } catch (e) {
    ftruncateSync(fd, before);
    throw e;
  } finally {
    closeSync(fd);
  }
  if (isNew && process.platform !== "win32") {
    const dirFd = openSync(dirname(filePath), "r"); // the new file's name must survive a crash too
    try {
      fsyncSync(dirFd);
    } finally {
      closeSync(dirFd);
    }
  }
}

/**
 * Verifies the existing book first (refusing to append to a tampered book), refuses a `seq` that
 * is already used and any line the reader would not accept, attaches `prevHash`, and appends one
 * compact JSON line, on disk before this returns. All of it happens inside the book's lock.
 *
 * @param {string} filePath
 * @param {object} entryFields
 * @param {string} expectedAssetRef
 * @param {ReturnType<typeof acquireBookLock>} [heldLock] the caller's lock on this book, if it has one
 */
export function appendBookEntry(filePath, entryFields, expectedAssetRef, heldLock) {
  if (heldLock && (heldLock.bookFile !== filePath || !heldLock.isHeld())) {
    throw new Error("appendBookEntry needs a lock that is held, on the same book");
  }
  const lock = heldLock ?? acquireBookLock(filePath);
  try {
    const book = readAndVerifyBook(filePath, expectedAssetRef);
    const full = {
      seq: entryFields.seq,
      assetRef: expectedAssetRef,
      reserve: String(entryFields.reserve),
      valuationTs: entryFields.valuationTs,
      envelopeHash: entryFields.envelopeHash,
      prevHash: book.lastHash,
      status: entryFields.status,
      ...(entryFields.reason !== undefined ? { reason: entryFields.reason } : {}),
    };
    const existing = book.bySeq.get(full.seq);
    const problem =
      fieldProblem(full, expectedAssetRef) ?? transitionProblem(full, existing, book.highestSeq);
    if (problem) {
      const used =
        full.status === "reserved" || full.status === "signed" || full.seq <= book.highestSeq;
      throw new CustodianError(
        used ? "SequenceAlreadyUsed" : "InvalidBookEntry",
        EXIT.BOOK,
        `${problem}${existing ? ` (the book says "${existing.latestStatus}")` : ""}; nothing was written`,
      );
    }
    const line = JSON.stringify(full);
    try {
      // A last line without its newline is legal to read; never glue the next line to it.
      appendDurably(filePath, `${book.endsWithNewline ? "" : "\n"}${line}\n`);
    } catch (e) {
      throw new CustodianError(
        "BookWriteFailed",
        EXIT.BOOK,
        `failed to write slip book ${filePath}: ${e.message}`,
      );
    }
    return { entry: full, hash: lineHash(line) };
  } finally {
    if (!heldLock) lock.release();
  }
}

/**
 * Implements the T8 §6 reconciliation table between book (B) and chain (C).
 *
 * `startedAt` is for the second check, inside the lock: the book's highest `seq` when this command
 * first looked. Numbers above it were taken by commands that overlap this one, and they do not
 * block it, because two people signing at once both get a number (T8.5 spec §7, AC-SB-1).
 *
 * @param {{ highestSeq: number, bySeq: Map<number, any> }} book
 * @param {{ sourceSeq: number, sourceEnvelopeHash: string | null, registrySeq: number, sourceReserve?: bigint, registryReserve?: bigint }} chain
 * @param {{ startedAt?: number }} [options]
 */
export function reconcileBookWithChain(book, chain, { startedAt = Infinity } = {}) {
  const B = book.highestSeq;
  const sourceSeq = Number(chain.sourceSeq ?? 0);
  const registrySeq = Number(chain.registrySeq ?? 0);
  const C = Math.max(sourceSeq, registrySeq);
  const sourceHash = chain.sourceEnvelopeHash ?? null;

  // Row 4: same seq, different envelope hash → STOP (key incident)
  if (
    sourceSeq > 0 &&
    sourceHash &&
    sourceHash.toLowerCase() !== ZERO_HASH &&
    book.bySeq.has(sourceSeq)
  ) {
    const local = book.bySeq.get(sourceSeq);
    if (local.envelopeHash.toLowerCase() !== sourceHash.toLowerCase()) {
      return {
        status: "KEY_INCIDENT",
        canSign: false,
        B,
        C,
        reason: `Same seq ${sourceSeq} has a different envelope hash on chain (${sourceHash}) than in the book (${local.envelopeHash}). Stop and treat as a key incident.`,
      };
    }
  }

  // Q35: the latest slip on chain, at the source or in the registry, is void in the book → STOP
  // until a person acknowledges it. Before the B/C rows, which would call this "in step".
  for (const [where, seq, reserve] of [
    ["attestation source", sourceSeq, chain.sourceReserve],
    ["registry", registrySeq, chain.registryReserve],
  ]) {
    const local = book.bySeq.get(seq);
    if (local?.latestStatus !== "void") continue;
    return {
      status: "VOID_SLIP_ON_CHAIN",
      canSign: false,
      B,
      C,
      voidSeq: seq,
      reason:
        `Slip ${seq} is void in the book, but the ${where} holds it as its latest. ` +
        `Reserve on the cancelled slip: ${local.reserve}. Reserve on chain now: ${reserve}. ` +
        `Nothing can be signed until a person has looked at this and recorded it with: ` +
        `pnpm m3:custodian ack --asset ${local.assetRef} --seq ${seq} --reason "<what happened>"`,
    };
  }

  // Row 3: B < C → STOP (book lost or someone else signed)
  if (B < C) {
    return {
      status: "BOOK_BEHIND_CHAIN",
      canSign: false,
      B,
      C,
      reason: `Chain holds seq ${C}, ahead of book's highest seq ${B}. Book may be lost or someone else signed. Stop; a human must investigate.`,
    };
  }

  // Row 2: B > C → unposted slip(s); post or mark void before signing B + 1 (never reuse seq)
  if (B > C) {
    const open = [...book.bySeq.values()].filter(
      (rec) => rec.seq > C && rec.seq <= startedAt && rec.latestStatus !== "void",
    );
    const reservedSeqs = open.filter((r) => r.latestStatus === "reserved").map((r) => r.seq);
    if (reservedSeqs.length > 0) {
      return {
        status: "RESERVED_NOT_SIGNED",
        canSign: false,
        B,
        C,
        reservedSeqs,
        nextSeq: B + 1,
        reason: `Number(s) ${reservedSeqs.join(", ")} reserved but never signed. If another sign command is running now, wait for it. Otherwise it stopped part-way: mark the number void; it is never reused.`,
      };
    }
    const unpostedSeqs = open.map((r) => r.seq).sort((a, b) => a - b);
    if (unpostedSeqs.length > 0) {
      return {
        status: "UNPOSTED_SLIP",
        canSign: false,
        B,
        C,
        unpostedSeqs,
        nextSeq: B + 1,
        reason: `Slip(s) ${unpostedSeqs.join(", ")} signed in book but not posted on chain (chain seq ${C}). Post them or mark them void first; never reuse a sequence number.`,
      };
    }
    return {
      status: B > startedAt ? "OVERLAPPING_SIGN" : "GAP_VOIDED",
      canSign: true,
      B,
      C,
      nextSeq: B + 1,
    };
  }

  // Row 1: B == C → in step, sign B + 1
  return {
    status: "IN_STEP",
    canSign: true,
    B,
    C,
    nextSeq: B + 1,
  };
}

/**
 * Rebuilds a lost slip book from on-chain `AttestationSubmitted` events.
 * Refuses to overwrite an existing non-empty book file.
 *
 * @param {string} filePath
 * @param {string} assetRef
 * @param {Array<{ seq: number | bigint, reserve: string | bigint, valuationTs: number | bigint, envelopeHash: string }>} events
 */
export function rebuildBookFromEvents(filePath, assetRef, events) {
  const lock = acquireBookLock(filePath);
  try {
    if (existsSync(filePath) && readFileSync(filePath, "utf8").length > 0) {
      throw new CustodianError(
        "BookAlreadyExists",
        EXIT.BOOK,
        `slip book already exists at ${filePath}; refusing to overwrite`,
      );
    }
    const sorted = [...events].sort((a, b) => Number(a.seq) - Number(b.seq));
    return sorted.map(
      (ev) =>
        appendBookEntry(
          filePath,
          {
            seq: Number(ev.seq),
            reserve: String(ev.reserve),
            valuationTs: Number(ev.valuationTs),
            envelopeHash: ev.envelopeHash,
            status: "submitted",
          },
          assetRef,
          lock,
        ).entry,
    );
  } finally {
    lock.release();
  }
}
