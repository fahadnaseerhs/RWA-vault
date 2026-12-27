#!/usr/bin/env node
/**
 * Fetches the pinned conformance vectors into vectors/fetched/ (S4-01, ADR 0009).
 *
 *   node scripts/fetch-vectors.mjs                download what is missing, check everything
 *   node scripts/fetch-vectors.mjs --check        re-hash existing files, no network
 *   ... --manifest <file> --dir <directory>       used by the tests, on a copy
 *
 * Every byte is hashed before it reaches its final name, so a mismatch leaves nothing
 * behind. The script never writes a hash: a new pin is a reviewed edit to manifest.json.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOWNLOAD_TIMEOUT_MS = 120_000;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : resolve(process.argv[index + 1]);
}

/** Read one member of a zip archive through its central directory. */
export function readZipMember(zip, name) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end === -1) throw new Error("not a zip archive");
  let offset = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left -= 1) {
    const method = zip.readUInt16LE(offset + 10);
    const size = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const local = zip.readUInt32LE(offset + 42);
    if (zip.toString("utf8", offset + 46, offset + 46 + nameLength) === name) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const body = zip.subarray(start, start + size);
      if (method === 0) return Buffer.from(body);
      if (method === 8) return inflateRawSync(body);
      throw new Error(`${name}: unsupported zip method ${method}`);
    }
    offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
  }
  throw new Error(`${name} is not in the archive`);
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function requireHash(label, bytes, expected) {
  const actual = sha256(bytes);
  if (actual !== expected) {
    throw new Error(`${label}: SHA-256 mismatch\n  expected ${expected}\n  actual   ${actual}`);
  }
}

async function install(target, bytes) {
  await mkdir(dirname(target), { recursive: true });
  const temporary = `${target}.partial-${process.pid}`;
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function processSource(source, directory, checkOnly) {
  if (source.lockfile) {
    const bytes = await readFile(join(packageRoot, source.lockfile));
    requireHash(source.lockfile, bytes, source.lockfileSha256);
  }
  const missing = [];
  for (const file of source.files) {
    const target = join(directory, source.directory, file.path);
    if (existsSync(target)) requireHash(file.path, await readFile(target), file.sha256);
    else if (checkOnly) throw new Error(`${file.path}: missing; run fetch-vectors`);
    else missing.push([file, target]);
  }
  if (missing.length === 0) return;

  let archive;
  if (source.archive) {
    archive = await download(source.archive.url);
    requireHash(source.archive.url, archive, source.archive.sha256);
  }
  await Promise.all(
    missing.map(async ([file, target]) => {
      const bytes = archive
        ? readZipMember(archive, file.member)
        : await download(source.baseUrl + file.path);
      requireHash(file.path, bytes, file.sha256);
      await install(target, bytes);
    }),
  );
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const directory = option("--dir", join(packageRoot, "vectors", "fetched"));
  const manifestPath = option("--manifest", join(packageRoot, "vectors", "manifest.json"));
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

  // Settle every source before reporting, so one bad file does not hide another.
  const entries = Object.entries(manifest.sources);
  const results = await Promise.allSettled(
    entries.map(([, source]) => processSource(source, directory, checkOnly)),
  );
  let failed = false;
  results.forEach((result, index) => {
    const [id, source] = entries[index];
    if (result.status === "rejected") {
      failed = true;
      console.error(`FAIL source ${id}: ${result.reason.message}`);
    } else {
      const detail =
        source.files.length === 0 ? "no files (pinned crates)" : `${source.files.length} files`;
      console.log(`ok   source ${id}: ${detail}, ${source.pinnedVersion}`);
    }
  });
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
