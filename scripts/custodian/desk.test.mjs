/** Screen S1's local signing program (T8.6 criteria 1 to 5, AC-T6.4-2, 3 and 7). */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join, resolve } from "node:path";
import { after, beforeEach, test } from "node:test";
import { encodeAbiParameters, encodeEventTopics, keccak256, parseAbi, toHex } from "viem";
import { REPO_ROOT, readCustodianKey, verifyAttestation } from "../onboard/lib.mjs";
import { bookPath, computeFineReserve, readAndVerifyBook } from "./book.mjs";
import { CODE_HEADER, NETWORKS, createDesk, deskServer, makeCode, parseBar } from "./desk.mjs";
import {
  ASSET,
  ASSET_ID,
  FAKE_SOURCE,
  NOW,
  addon,
  chainState,
  makeTempSetup,
  resetChain,
  rpcUrl,
} from "./test-chain.mjs";

const BAR = { serial: "QX-771203", refiner: "Hidden Refiner", gross: "1000", fineness: "999.9" };
const WEIGHED = { asset: ASSET, bars: [BAR], scale: "Bench scale 4", calibrated: "2026-11-02" };
const CODE = "ABCD-2345";
const GRAM = 10n ** 18n;
const EVENT = parseAbi([
  "event AttestationSubmitted(bytes32 indexed assetId, uint64 seq, uint256 reserve, uint64 valuationTs, bytes32 envelopeHash, address indexed submitter)",
]);

beforeEach(() => emptyChain());

/** Nothing registered and nothing posted: where a new custodian starts. */
function emptyChain(over = {}) {
  resetChain({
    state: 0,
    registrySeq: 0,
    registryReserve: 0n,
    sourceLatest: { assetId: ASSET_ID, reserve: 0n, seq: 0n, valuationTs: 0n },
    ...over,
  });
}

function setup(over = {}) {
  const t = makeTempSetup();
  const keyTarget = resolve(t.root, "registered");
  const desk = createDesk({
    dir: t.custDir,
    chainId: 31337,
    rpcUrl,
    deployments: t.depPath,
    keyTarget,
    addon,
    ...over,
  });
  return { ...t, keyTarget, desk };
}

async function ready(over) {
  const s = setup(over);
  await s.desk.createKey();
  s.desk.addLot(ASSET);
  return s;
}

const refuses = (code) => (e) => {
  assert.equal(e.code, code, e.message);
  return true;
};

/** What the submitter does: the mock chain now holds this slip. */
function post(slip, over = {}) {
  const att = JSON.parse(slip.text);
  chainState.sourceLatest = {
    assetId: ASSET_ID,
    reserve: BigInt(att.reserve),
    seq: BigInt(att.seq),
    valuationTs: BigInt(att.valuationTs),
  };
  chainState.sourceEnvelopeHash = keccak256(toHex(Buffer.from(slip.text)));
  const [reserve, hash] = [BigInt(att.reserve), chainState.sourceEnvelopeHash];
  chainState.logs.push({
    address: FAKE_SOURCE,
    topics: encodeEventTopics({
      abi: EVENT,
      eventName: "AttestationSubmitted",
      args: { assetId: ASSET_ID, submitter: FAKE_SOURCE },
    }),
    data: encodeAbiParameters(
      [{ type: "uint64" }, { type: "uint256" }, { type: "uint64" }, { type: "bytes32" }],
      [BigInt(att.seq), reserve, BigInt(att.valuationTs), over.hash ?? hash],
    ),
    blockNumber: "0x1",
    blockHash: "0x" + "11".repeat(32),
    transactionHash: "0x" + "ab".repeat(32),
    transactionIndex: "0x0",
    logIndex: "0x0",
    removed: false,
  });
}

async function signNow(desk, weighed = WEIGHED) {
  const review = await desk.review(weighed);
  const done = await desk.sign({ id: review.id });
  assert.equal(done.signed, true);
  return done.slip;
}

test("AC-T8.6-1: fine weight is the sum over the bars, each as the command tool computes it", async () => {
  const { desk } = await ready();
  const bars = [
    BAR,
    { ...BAR, serial: "QX-2", gross: "12.4417", fineness: "995" },
    { ...BAR, serial: "QX-3", gross: "400.5", fineness: "916.7" },
  ];
  const { fine } = await desk.review({ ...WEIGHED, bars });
  assert.deepEqual(desk.total({ bars }), { fine }); // what the page shows while typing
  const byTool =
    computeFineReserve((1000n * GRAM).toString(), 9999) +
    computeFineReserve(((124417n * GRAM) / 10000n).toString(), 9950) +
    computeFineReserve(((4005n * GRAM) / 10n).toString(), 9167);
  assert.equal(fine, byTool.toString());
  // Nothing is ever rounded away: one bar or many, the total is the same.
  assert.equal((byTool * 10000n * 10000n) % GRAM, 0n);
});

test("a bar is refused when a figure is not a plain number, and never guessed", () => {
  assert.deepEqual(parseBar(BAR, 1), { ...BAR, grossBase: (1000n * GRAM).toString(), parts: 9999 });
  for (const wrong of [
    { gross: "" },
    { gross: "1,000" },
    { gross: "1e3" },
    { gross: "-1" },
    { gross: "0" },
    { gross: "1.00001" }, // finer than any scale here
    { fineness: "1000.1" },
    { fineness: "0" },
    { fineness: "999.99" }, // the slip knows parts per 10,000
    { serial: " " },
    { refiner: "" },
  ]) {
    assert.throws(
      () => parseBar({ ...BAR, ...wrong }, 1),
      refuses("InvalidBar"),
      JSON.stringify(wrong),
    );
  }
});

test("the same bar twice, a missing scale and a future calibration date are refused", async () => {
  const { desk } = await ready();
  await assert.rejects(desk.review({ ...WEIGHED, bars: [BAR, { ...BAR }] }), refuses("BarTwice"));
  await assert.rejects(desk.review({ ...WEIGHED, scale: " " }), refuses("ScaleMissing"));
  await assert.rejects(
    desk.review({ ...WEIGHED, calibrated: "3001-01-01" }),
    refuses("ScaleMissing"),
  );
  await assert.rejects(desk.review({ ...WEIGHED, asset: "gold-lot-009" }), refuses("UnknownAsset"));
});

test("first use: makes a key once, and only its public half can be registered", async () => {
  const { desk, custDir, keyTarget } = setup();
  assert.equal((await desk.status()).key, undefined);
  const { hash } = await desk.createKey();
  await assert.rejects(desk.createKey(), refuses("KeyAlreadyExists"));

  let { key } = await desk.status();
  assert.deepEqual(key, { hash, registered: undefined, isRegistered: false });
  desk.registerKey({ replaces: undefined });
  ({ key } = await desk.status());
  assert.equal(key.isRegistered, true);
  assert.deepEqual(readdirSync(keyTarget).sort(), ["custodian.json", "custodian.mldsa65.pub"]);
  assert.match(readFileSync(join(keyTarget, "custodian.json"), "utf8"), /simulated custodian/);
  // The operator's own reader takes it, also for the public network (T5.3a rule 2).
  assert.equal(readCustodianKey(keyTarget, 421614).length, 1952);
  assert.ok(existsSync(join(custDir, "custodian.mldsa65.key")));
});

test("another registered key is replaced only when the person was shown that one", async () => {
  const { desk, keyTarget } = await ready();
  mkdirSync(keyTarget, { recursive: true });
  const old = "0x" + "22".repeat(32);
  writeFileSync(join(keyTarget, "custodian.json"), JSON.stringify({ custodianKeyHash: old }));
  assert.throws(() => desk.registerKey({}), refuses("OtherKeyRegistered"));
  assert.equal((await desk.status()).key.registered, old);
  desk.registerKey({ replaces: old });
  assert.equal((await desk.status()).key.isRegistered, true);
});

test("the key can be made and registered before any contract exists on the network", async () => {
  const { desk } = setup({ deployments: resolve(REPO_ROOT, "no-such-file.json") });
  await desk.createKey();
  const s = await desk.status();
  assert.equal(s.problem.code, "DeploymentMissing");
  assert.ok(s.key.hash);
});

test("signing: preview writes nothing, then the slip verifies and the bars stay here (AC-T8.6-4)", async () => {
  const { desk, custDir, keyTarget } = await ready();
  desk.registerKey({});
  const review = await desk.review(WEIGHED);
  assert.deepEqual(
    [review.asset, review.seq, review.fine, review.valuationTs, review.last],
    [ASSET, 1, ((9999n * GRAM) / 10n).toString(), NOW, undefined],
  );
  assert.equal(existsSync(bookPath(custDir, ASSET)), false);

  const { slip } = await desk.sign({ id: review.id });
  const v = await verifyAttestation({
    attBytes: Buffer.from(slip.text),
    loadPublicKey: () => readCustodianKey(keyTarget),
    chainId: 31337,
    inputAssetRef: ASSET,
    addon,
  });
  assert.deepEqual([v.seq, v.reserve], [1, review.fine]);
  assert.equal(slip.name, `${ASSET}.seq1.att.json`);

  // A slip holds nothing but these; the bars are in the custodian's own folder.
  assert.deepEqual(Object.keys(JSON.parse(slip.text)).sort(), [
    "algorithm",
    "assetRef",
    "chainId",
    "format",
    "reserve",
    "seq",
    "signature",
    "valuationTs",
  ]);
  const kept = JSON.parse(readFileSync(join(custDir, "weighings", `${ASSET}.seq1.json`), "utf8"));
  assert.deepEqual(kept.bars, [BAR]);
  assert.equal(kept.scale, WEIGHED.scale);
  for (const secret of [BAR.serial, BAR.refiner, WEIGHED.scale]) {
    assert.ok(!readFileSync(bookPath(custDir, ASSET), "utf8").includes(secret));
  }
  await assert.rejects(desk.sign({ id: review.id }), refuses("ReviewGone")); // once only
});

test("AC-T8.6-2: another weight than the last slip needs a reason", async () => {
  const { desk, custDir } = await ready();
  post(await signNow(desk));
  await desk.review(WEIGHED); // the same weight: nothing to explain

  const lower = { ...WEIGHED, bars: [{ ...BAR, gross: "900" }] };
  await assert.rejects(desk.review(lower), refuses("ReasonMissing"));
  await assert.rejects(desk.review({ ...lower, reason: "  " }), refuses("ReasonMissing"));
  const slip = await signNow(desk, { ...lower, reason: "One bar taken out" });
  assert.equal(JSON.parse(slip.text).reserve, ((89991n * GRAM) / 100n).toString());
  const last = readAndVerifyBook(bookPath(custDir, ASSET), ASSET).entries.at(-1);
  assert.equal(last.reason, "One bar taken out");
  assert.ok(!slip.text.includes("One bar"));
});

test("an empty lot can be signed as zero, with a reason", async () => {
  const { desk } = await ready();
  post(await signNow(desk));
  const slip = await signNow(desk, { asset: ASSET, bars: [], reason: "All gold was collected" });
  assert.equal(JSON.parse(slip.text).reserve, "0");
});

test("AC-T8.6-3: two windows that sign at once get two numbers", async () => {
  const { desk, custDir } = await ready();
  const [a, b] = await Promise.all([desk.review(WEIGHED), desk.review(WEIGHED)]);
  assert.deepEqual([a.seq, b.seq], [1, 1]);
  const results = await Promise.all([desk.sign({ id: a.id }), desk.sign({ id: b.id })]);
  const [first, second] = results.sort((x) => (x.signed ? -1 : 1));
  assert.equal(first.slip.seq, 1);
  // The other person had "slip 1" on the screen, so they read the new number first.
  assert.equal(second.signed, false);
  assert.equal(second.review.seq, 2);
  const again = await desk.sign({ id: second.review.id });
  assert.equal(again.slip.seq, 2);
  const book = readAndVerifyBook(bookPath(custDir, ASSET), ASSET);
  assert.deepEqual([...book.bySeq.keys()], [1, 2]);
});

test("AC-T8.6-5: a cancelled slip found on chain blocks signing until it is acknowledged", async () => {
  const { desk } = await ready();
  const slip = await signNow(desk);
  let [lot] = (await desk.status()).lots;
  assert.deepEqual([lot.check, lot.open], ["UNPOSTED_SLIP", [1]]);
  await assert.rejects(desk.review(WEIGHED), refuses("UNPOSTED_SLIP"));

  await assert.rejects(desk.cancel({ asset: ASSET, seq: 1, reason: "" }), refuses("ReasonMissing"));
  await desk.cancel({ asset: ASSET, seq: 1, reason: "Wrong bar weighed" });
  post(slip); // someone posts it anyway
  [lot] = (await desk.status()).lots;
  assert.equal(lot.check, "VOID_SLIP_ON_CHAIN");
  assert.deepEqual(lot.alarm, {
    seq: 1,
    cancelled: JSON.parse(slip.text).reserve,
    onChain: JSON.parse(slip.text).reserve,
  });
  await assert.rejects(desk.review(WEIGHED), refuses("VOID_SLIP_ON_CHAIN"));

  await assert.rejects(
    desk.acknowledge({ asset: ASSET, seq: 1, reason: " " }),
    refuses("ReasonMissing"),
  );
  await desk.acknowledge({ asset: ASSET, seq: 1, reason: "Told the submitter" });
  [lot] = (await desk.status()).lots;
  assert.deepEqual([lot.check, lot.alarm], ["IN_STEP", undefined]);
  assert.equal((await signNow(desk)).seq, 2);
});

test("an alarm that rose after the preview still stops the signature", async () => {
  const { desk, custDir } = await ready();
  const { id } = await desk.review(WEIGHED);
  chainState.sourceLatest = { ...chainState.sourceLatest, seq: 5n };
  await assert.rejects(desk.sign({ id }), refuses("BOOK_BEHIND_CHAIN"));
  assert.equal(existsSync(join(custDir, "envelopes")), false);
});

test("a book that was edited is an alarm for that lot, not a broken page", async () => {
  const { desk, custDir } = await ready();
  await signNow(desk);
  const file = bookPath(custDir, ASSET);
  writeFileSync(file, readFileSync(file, "utf8").replace("999900", "999800"));
  const [lot] = (await desk.status()).lots;
  assert.equal(lot.check, "BookIntegrityError");
});

test("today shows the last slip and until when it counts", async () => {
  const { desk } = await ready();
  post(await signNow(desk));
  chainState.state = 2;
  const [lot] = (await desk.status()).lots;
  assert.equal(lot.last.seq, 1);
  assert.equal(lot.last.valuationTs, NOW);
  assert.equal(lot.validUntil, NOW + 86400);
  assert.equal(lot.posted, true);
});

test("the slip book marks each slip against the chain", async () => {
  const { desk } = await ready();
  post(await signNow(desk));
  await signNow(desk);
  await desk.cancel({ asset: ASSET, seq: 2, reason: "Weighed again" });
  await signNow(desk);
  const marks = async () => (await desk.book(ASSET)).slips.map((s) => [s.seq, s.status, s.mark]);
  assert.deepEqual(await marks(), [
    [3, "signed", "absent"],
    [2, "void", "absent"],
    [1, "signed", "match"],
  ]);
  assert.equal((await desk.book(ASSET)).slips[1].reason, "Weighed again");
  assert.equal(desk.slipFile({ asset: ASSET, seq: 3 }).name, `${ASSET}.seq3.att.json`);
  assert.throws(() => desk.slipFile({ asset: ASSET, seq: 2 }), refuses("SlipCancelled"));
  assert.throws(() => desk.slipFile({ asset: "../../x", seq: 1 }), refuses("InvalidAssetId"));
});

test("a slip on chain that the book does not hold, or holds differently, is marked", async () => {
  const { desk } = await ready();
  const slip = await signNow(desk);
  post(slip, { hash: "0x" + "33".repeat(32) });
  assert.equal((await desk.book(ASSET)).slips[0].mark, "different");
  post({ text: JSON.stringify({ ...JSON.parse(slip.text), seq: 7 }) });
  const [newest] = (await desk.book(ASSET)).slips;
  assert.deepEqual([newest.seq, newest.status, newest.mark], [7, undefined, "unknown"]);
});

test("a folder of one network is refused on another, and so is a chain that is not the chosen one", async () => {
  const { custDir, depPath, keyTarget } = await ready();
  const open = (chainId) =>
    createDesk({ dir: custDir, chainId, rpcUrl, deployments: depPath, keyTarget, addon });
  assert.throws(() => open(421614), refuses("FolderOfOtherNetwork"));
  chainState.chainId = 421614;
  const s = await open(31337).status();
  assert.equal(s.problem.code, "WrongNetwork");
  await assert.rejects(open(31337).review(WEIGHED), refuses("WrongNetwork"));
});

test("on the public network the same steps give a slip for that network", async () => {
  chainState.chainId = 421614;
  const { desk } = await ready({ chainId: 421614 });
  assert.equal(JSON.parse((await signNow(desk)).text).chainId, 421614);
  assert.notEqual(NETWORKS.public.folder, NETWORKS.practice.folder);
  assert.equal(NETWORKS.public.keyTarget, "script/input");
});

test("a folder inside the repo is refused before anything is made", () => {
  assert.throws(
    () => createDesk({ dir: resolve(REPO_ROOT, "x"), chainId: 31337, rpcUrl, addon }),
    refuses("KeyPathInsideRepo"),
  );
});

// The door: only this program's own page, with the code from its window.

const servers = [];
after(() => servers.forEach((s) => s.close()));

async function serve(desk) {
  const root = makeTempSetup().root;
  const pages = join(root, "web");
  mkdirSync(pages);
  writeFileSync(join(pages, "index.html"), "<p>desk</p>");
  writeFileSync(join(root, "outside.txt"), "private");
  const server = deskServer({ desk, code: CODE, pages });
  servers.push(server);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  const own = `127.0.0.1:${port}`;
  return (method, path, { body, headers = {}, drop = [] } = {}) =>
    new Promise((done, fail) => {
      const all = {
        host: own,
        origin: `http://${own}`,
        [CODE_HEADER]: CODE,
        "content-type": "application/json",
        ...headers,
      };
      for (const h of drop) delete all[h];
      const req = request({ host: "127.0.0.1", port, method, path, headers: all }, (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => done({ status: res.statusCode, text, headers: res.headers }));
      });
      req.on("error", fail);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
}

test("AC-T6.4-3: another page, another name for this computer, and a missing code are refused", async () => {
  const { desk, custDir } = setup();
  const ask = await serve(desk);
  for (const wrong of [
    { headers: { origin: "http://evil.example" } },
    { headers: { origin: "http://127.0.0.1:5174" } }, // another program on this computer
    { headers: { origin: "null" } },
    { drop: ["origin"] },
    { headers: { host: "evil.example" } }, // a name that points here (DNS rebinding)
    { drop: [CODE_HEADER] },
    { headers: { [CODE_HEADER]: "ABCD-2346" } },
  ]) {
    const { status } = await ask("POST", "/api/key", { body: {}, ...wrong });
    assert.ok(status === 403 || status === 401, JSON.stringify(wrong));
  }
  assert.equal(existsSync(custDir), false);
  assert.equal((await ask("GET", "/api/status", { drop: [CODE_HEADER] })).status, 401);
  assert.equal((await ask("GET", "/api/status", { drop: ["origin"] })).status, 200); // as browsers do
  assert.equal((await ask("POST", "/api/key", { body: {} })).status, 200);
});

test("the code may be typed in small letters, and guessing is stopped", async () => {
  const ask = await serve(setup().desk);
  const typed = (code) => ask("GET", "/api/status", { headers: { [CODE_HEADER]: code } });
  assert.equal((await typed("abcd2345")).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await typed(`WRNG-${2000 + i}`)).status, 401);
  assert.equal((await typed(CODE)).status, 423); // start the program again for a new code
  assert.match(makeCode(), /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  assert.notEqual(makeCode(), makeCode());
});

test("the page may talk to nobody else, and files outside it are not served", async () => {
  const ask = await serve(setup().desk);
  const page = await ask("GET", "/", { drop: ["origin", CODE_HEADER] });
  assert.equal(page.text, "<p>desk</p>");
  assert.match(
    page.headers["content-security-policy"],
    /default-src 'self'.*frame-ancestors 'none'/,
  );
  assert.match(page.headers["content-security-policy"], /connect-src 'self'/);
  assert.equal(page.headers["access-control-allow-origin"], undefined);
  for (const path of [
    "/../outside.txt",
    "/%2e%2e/outside.txt",
    "/..%5coutside.txt",
    "/%",
    "/x.js",
  ]) {
    const r = await ask("GET", path);
    assert.ok(r.status >= 400 && !r.text.includes("private"), path);
  }
});

test("AC-T6.4-2: no answer ever holds the private key", async () => {
  const { desk, custDir } = setup();
  const ask = await serve(desk);
  const answers = [];
  const call = async (method, path, body) => {
    const r = await ask(method, path, { body });
    answers.push(r.text);
    assert.equal(r.status, 200, `${path}: ${r.text}`);
    return JSON.parse(r.text);
  };
  await call("POST", "/api/key", {});
  await call("POST", "/api/register", {});
  await call("POST", "/api/lots", { asset: ASSET });
  const { id } = await call("POST", "/api/review", WEIGHED);
  await call("POST", "/api/sign", { id });
  await call("GET", "/api/status");
  await call("GET", `/api/book?asset=${ASSET}`);
  await call("GET", `/api/slip?asset=${ASSET}&seq=1`);
  await call("POST", "/api/cancel", { asset: ASSET, seq: 1, reason: "test" });
  const all = answers.join("\n");
  const key = readFileSync(join(custDir, "custodian.mldsa65.key"));
  for (const form of ["base64", "hex", "latin1"]) {
    for (let at = 0; at + 24 <= key.length; at += 24) {
      assert.ok(!all.includes(key.subarray(at, at + 24).toString(form)), `${form} at ${at}`);
    }
  }
  assert.ok(!all.includes(custDir.replaceAll("\\", "\\\\")), "no folder path either");
});

test("a refusal reaches the page as a sentence with its name, without the RPC address", async () => {
  const { desk } = await ready({ rpcUrl: "http://127.0.0.1:1/secret-key" });
  const ask = await serve(desk);
  const r = await ask("POST", "/api/review", { body: WEIGHED });
  assert.equal(r.status, 400);
  assert.equal(JSON.parse(r.text).code, "RpcUnreachable");
  assert.ok(!r.text.includes("secret-key"));
  assert.equal((await ask("POST", "/api/review", { body: { ...WEIGHED, bars: "x" } })).status, 400);
  assert.equal((await ask("GET", "/api/nothing")).status, 404);
});
