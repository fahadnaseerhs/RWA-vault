/**
 * The slip-book lock (T8.5 spec §9 stage 1): one writer per book, across processes.
 *
 * The lock is the file `<book>.lock`, naming its holder. It is created complete, by hard-linking
 * a finished temporary file, so nobody ever sees a lock without a name in it. It is held for
 * milliseconds and never while a person is being asked something.
 *
 * A lock is taken over only when its process is gone. The right to remove one particular dead
 * lock is itself exclusive (a claim file carrying that lock's token), because two processes that
 * both saw the dead lock could otherwise delete each other's new one.
 */
import { randomUUID } from "node:crypto";
import {
  closeSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { hostname } from "node:os";
import { basename, dirname } from "node:path";
import { CustodianError, EXIT } from "./errors.mjs";

const POLL_MS = 25;
const DEFAULT_TIMEOUT_MS = 60_000;
/** On Windows a file that is just being deleted or read answers with one of these for a moment. */
const TRANSIENT = new Set(["EPERM", "EACCES", "EBUSY"]);

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function writeNewFile(path, text) {
  const fd = openSync(path, "wx", 0o600);
  try {
    writeSync(fd, text);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

function unlinkIfPresent(path) {
  for (let i = 0; ; i++) {
    try {
      return unlinkSync(path);
    } catch (e) {
      if (e.code === "ENOENT") return;
      if (!TRANSIENT.has(e.code) || i >= 200) throw e;
      sleep(POLL_MS);
    }
  }
}

/** @returns the holder, or undefined when there is no lock or it cannot be read right now */
function readHolder(lockPath) {
  let text;
  try {
    text = readFileSync(lockPath, "utf8");
  } catch (e) {
    if (e.code === "ENOENT" || TRANSIENT.has(e.code)) return undefined;
    throw e;
  }
  try {
    const h = JSON.parse(text);
    if (typeof h.token === "string" && Number.isSafeInteger(h.pid) && h.pid > 0) return h;
  } catch {
    // Not a lock this tool wrote: reported by file name and never removed.
  }
  return { unreadable: true };
}

/** True only when the holder certainly no longer runs. Another computer's process is unknown. */
function isGone(holder) {
  if (holder.unreadable || holder.host !== hostname()) return false;
  try {
    process.kill(holder.pid, 0);
    return false;
  } catch (e) {
    return e.code === "ESRCH";
  }
}

function describe(holder) {
  return holder.unreadable
    ? "a holder it does not name"
    : `process ${holder.pid} on ${holder.host} (${holder.command}, since ${holder.since})`;
}

/** Removes the lock carrying `token`, unless another process already did. */
function removeDeadLock(lockPath, token) {
  const claim = `${lockPath}.${token}.takeover`;
  try {
    writeNewFile(claim, `${process.pid}\n`);
  } catch (e) {
    if (e.code === "EEXIST" || TRANSIENT.has(e.code)) return false;
    throw e;
  }
  try {
    // Read again under the claim: a process that finished the takeover may hold a new lock now.
    if (readHolder(lockPath)?.token !== token) return false;
    unlinkIfPresent(lockPath);
    return true;
  } finally {
    unlinkIfPresent(claim);
  }
}

/**
 * Takes the lock of the book at `bookFile`, waiting while a running process holds it.
 *
 * @param {string} bookFile
 * @param {{ timeoutMs?: number, report?: (message: string) => void }} [options]
 * @returns {{ bookFile: string, isHeld: () => boolean, release: () => void }}
 */
export function acquireBookLock(
  bookFile,
  { timeoutMs = DEFAULT_TIMEOUT_MS, report = console.error } = {},
) {
  const lockPath = `${bookFile}.lock`;
  const token = randomUUID();
  const mine = `${lockPath}.${token}.new`;
  const command = [basename(process.argv[1] ?? "node"), process.argv[2] ?? ""].join(" ").trim();
  try {
    mkdirSync(dirname(bookFile), { recursive: true });
    writeNewFile(
      mine,
      JSON.stringify({
        token,
        pid: process.pid,
        host: hostname(),
        command,
        since: new Date().toISOString(),
      }),
    );
  } catch (e) {
    throw new CustodianError(
      "BookWriteFailed",
      EXIT.BOOK,
      `failed to lock slip book ${bookFile}: ${e.message}`,
    );
  }

  try {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      try {
        linkSync(mine, lockPath);
        break;
      } catch (e) {
        if (e.code !== "EEXIST" && !TRANSIENT.has(e.code)) {
          throw new CustodianError(
            "BookWriteFailed",
            EXIT.BOOK,
            `failed to lock slip book ${bookFile}: ${e.message}`,
          );
        }
      }
      const holder = readHolder(lockPath);
      if (holder && isGone(holder) && removeDeadLock(lockPath, holder.token)) {
        report(
          `StaleLockTakenOver: ${lockPath} was left by ${describe(holder)}, which is no longer running`,
        );
        continue;
      }
      if (Date.now() >= deadline) {
        throw new CustodianError(
          "BookLocked",
          EXIT.BOOK,
          `slip book ${bookFile} is held by ${holder ? describe(holder) : "another process"}. ` +
            `Nothing was written. If you are sure that no custodian command is running, delete ${lockPath}`,
        );
      }
      sleep(POLL_MS);
    }
  } finally {
    unlinkIfPresent(mine);
  }

  let held = true;
  return {
    bookFile,
    isHeld: () => held,
    release() {
      if (!held) return;
      held = false;
      if (readHolder(lockPath)?.token === token) unlinkIfPresent(lockPath);
    },
  };
}
