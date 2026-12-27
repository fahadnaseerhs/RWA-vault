/** S4-01: a changed byte, a missing file and a wrong pin each fail, and leave nothing behind. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./fetch-vectors.mjs", import.meta.url));
const body = Buffer.from("pinned vector bytes\n");
const pin = createHash("sha256").update(body).digest("hex");
let server;
let root;

before(async () => {
  root = await mkdtemp(join(tmpdir(), "pq-vectors-"));
  server = createServer((_, response) => response.end(body));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
});
after(async () => {
  server.close();
  await rm(root, { recursive: true, force: true });
});

async function setup(name, sha256) {
  const dir = join(root, name);
  await mkdir(dir);
  const manifest = join(dir, "manifest.json");
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const source = {
    pinnedVersion: "t",
    baseUrl,
    directory: "a",
    files: [{ path: "v.json", sha256 }],
  };
  await writeFile(manifest, JSON.stringify({ sources: { A: source } }));
  const out = join(dir, "fetched");
  const run = (...extra) =>
    new Promise((done) => {
      const child = spawn(process.execPath, [
        script,
        "--manifest",
        manifest,
        "--dir",
        out,
        ...extra,
      ]);
      let stderr = "";
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.once("exit", (code) => done({ code, stderr }));
    });
  return { out, run };
}

test("fetches, then rejects a one-byte change offline", async () => {
  const { out, run } = await setup("good", pin);
  assert.equal((await run()).code, 0);
  assert.equal((await run("--check")).code, 0);
  const file = join(out, "a", "v.json");
  const bytes = await readFile(file);
  bytes[0] ^= 1;
  await writeFile(file, bytes);
  for (const args of [["--check"], []]) {
    const result = await run(...args);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /v\.json: SHA-256 mismatch/);
  }
});

test("a wrong pin leaves no file behind", async () => {
  const { out, run } = await setup("bad", "0".repeat(64));
  const result = await run();
  assert.equal(result.code, 1);
  assert.match(result.stderr, /SHA-256 mismatch/);
  assert.deepEqual(await readdir(out).catch(() => []), []);
});

test("--check fails when a file is missing", async () => {
  const { run } = await setup("missing", pin);
  const result = await run("--check");
  assert.equal(result.code, 1);
  assert.match(result.stderr, /v\.json: missing/);
});

test("Source D lockfile pin passes on match and fails on mismatch", async () => {
  const realManifest = JSON.parse(
    await readFile(new URL("../vectors/manifest.json", import.meta.url), "utf8"),
  );
  const sourceD = realManifest.sources.D;
  const dir = join(root, "lockfile");
  await mkdir(dir);
  const runWith = async (name, lockfileSha256, ...extra) => {
    const manifest = join(dir, `${name}.json`);
    await writeFile(manifest, JSON.stringify({ sources: { D: { ...sourceD, lockfileSha256 } } }));
    return new Promise((done) => {
      const child = spawn(process.execPath, [
        script,
        "--manifest",
        manifest,
        "--dir",
        join(dir, "fetched"),
        ...extra,
      ]);
      let stderr = "";
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.once("exit", (code) => done({ code, stderr }));
    });
  };

  assert.equal((await runWith("good", sourceD.lockfileSha256, "--check")).code, 0);
  for (const args of [["--check"], []]) {
    const bad = await runWith("bad", "0".repeat(64), ...args);
    assert.equal(bad.code, 1);
    assert.match(bad.stderr, /native\/oracle\/Cargo\.lock: SHA-256 mismatch/);
  }
});
