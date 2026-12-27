import loadWasm, {
  decapsulate,
  encapsulate,
  init as initCrypto,
  keygen,
  sign,
  verify,
} from "../pkg/rwa_vault_pq_core.js";

const result = document.querySelector("#result");
const GOLDEN = "/vectors/project/v1";

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function expectCode(operation, expectedCode) {
  try {
    await operation();
  } catch (error) {
    assert(error?.code === expectedCode, `expected ${expectedCode}, received ${error?.code}`);
    return;
  }
  throw new Error(`expected ${expectedCode}, but the operation succeeded`);
}

async function readJson(path) {
  const response = await fetch(path);
  assert(response.ok, `failed to read ${path}: ${response.status}`);
  return response.json();
}

async function postJson(path, value) {
  const response = await fetch(path, { method: "POST", body: JSON.stringify(value) });
  assert(response.ok, `failed to write ${path}: ${response.status}`);
}

const fromHex = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16));
const toHex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

function replaceGetRandomValues(value) {
  const crypto = globalThis.crypto;
  const previous = Object.getOwnPropertyDescriptor(crypto, "getRandomValues");
  Object.defineProperty(crypto, "getRandomValues", {
    configurable: true,
    value,
    writable: true,
  });
  return () => {
    if (previous) {
      Object.defineProperty(crypto, "getRandomValues", previous);
    } else {
      delete crypto.getRandomValues;
    }
  };
}

/** ADR 0007: no operation before a successful entropy probe, and a bad probe fails closed. */
async function entropyChecks() {
  await expectCode(() => keygen("falcon-512"), "NOT_INITIALISED");

  let restore = replaceGetRandomValues(undefined);
  await expectCode(() => initCrypto(), "RNG_FAILURE");
  await expectCode(() => keygen("falcon-512"), "NOT_INITIALISED");
  restore();

  restore = replaceGetRandomValues((bytes) => {
    bytes.fill(0);
    return bytes;
  });
  await expectCode(() => initCrypto(), "RNG_FAILURE");
  await expectCode(() => keygen("falcon-512"), "NOT_INITIALISED");
  restore();

  for (let draw = 0; draw < 1_000; draw += 1) {
    initCrypto();
  }
}

/** A fresh browser key pair signs, crosses as bytes, and a tampered signature is `false`. */
function liveFalconCheck() {
  const message = new TextEncoder().encode("RWA-Vault browser Falcon check");
  const pair = keygen("falcon-512");
  const publicKey = pair.publicKey;
  const privateKey = pair.privateKey;
  const signature = sign("falcon-512", privateKey, message);
  privateKey.fill(0);
  pair.free();
  assert(publicKey instanceof Uint8Array, "public key did not cross as Uint8Array");
  assert(signature instanceof Uint8Array, "signature did not cross as Uint8Array");
  assert(signature.length === 666, "WASM Falcon signature is not 666 bytes");
  assert(verify("falcon-512", publicKey, message, signature), "WASM self-verification failed");
  signature[1] ^= 1;
  assert(
    verify("falcon-512", publicKey, message, signature) === false,
    "tampered signature did not return false",
  );
}

/** The TypeScript loader the apps use (`@rwa-vault/pq-core/wasm`) starts here too, not only in Node. */
async function loaderCheck() {
  const { createWasmAdapter } = await import("../dist/wasm.js");
  const adapter = createWasmAdapter();
  await adapter.init();
  const message = new TextEncoder().encode("RWA-Vault browser loader check");
  const pair = await adapter.keygen("ml-dsa-65");
  const signature = await adapter.sign("ml-dsa-65", pair.privateKey, message);
  pair.privateKey.fill(0);
  assert(
    await adapter.verify("ml-dsa-65", pair.publicKey, message, signature),
    "the loader's adapter refused its own signature",
  );
  signature[1] ^= 1;
  assert(
    (await adapter.verify("ml-dsa-65", pair.publicKey, message, signature)) === false,
    "the loader's adapter accepted a tampered signature",
  );
}

class Rows {
  #rows = new Map();

  record(source, algorithm, operation, id, ok) {
    const key = `${source}|${algorithm}|${operation}`;
    if (!this.#rows.has(key)) {
      this.#rows.set(key, { source, algorithm, operation, pass: 0, fail: 0, failures: [] });
    }
    const row = this.#rows.get(key);
    if (ok) row.pass += 1;
    else {
      row.fail += 1;
      row.failures.push(id);
    }
  }

  get all() {
    return [...this.#rows.values()];
  }
}

function decapsulatesTo(entry) {
  const secret = decapsulate(entry.algorithm, fromHex(entry.privateKey), fromHex(entry.ciphertext));
  return toHex(secret) === entry.sharedSecret;
}

function verdict(entry) {
  return verify(
    entry.algorithm,
    fromHex(entry.publicKey),
    fromHex(entry.message),
    fromHex(entry.signature),
  );
}

/** S4-13: every Source E case. Returns the executed count. */
async function goldenVectors(rows) {
  const index = await readJson(`${GOLDEN}/index.json`);
  let executed = 0;
  for (const { file, algorithm, caseCount } of index.files) {
    const { cases } = await readJson(`${GOLDEN}/${file}`);
    assert(cases.length === caseCount, `${file}: case count differs from index.json`);
    for (const entry of cases) {
      const ok = entry.signature ? verdict(entry) === entry.valid : decapsulatesTo(entry);
      rows.record("E", algorithm, "golden-wasm", entry.id, ok);
      executed += 1;
    }
  }
  assert(executed === index.caseCount, `ran ${executed} of ${index.caseCount} golden cases`);
  return executed;
}

/** S4-15: check what native produced, then answer each case with the same key. */
async function crossRuntime(rows) {
  const { cases } = await readJson("/browser-tests/artifacts/native-cases.json");
  assert(cases.length > 0, "no native cases");
  const answers = cases.map((entry) => {
    const { id, source, algorithm } = entry;
    const operation = `native-to-wasm (${source})`;
    if (entry.signature) {
      rows.record("G", algorithm, operation, id, verdict(entry));
      const signature = sign(algorithm, fromHex(entry.privateKey), fromHex(entry.message));
      return { id, signature: toHex(signature) };
    }
    rows.record("G", algorithm, operation, id, decapsulatesTo(entry));
    const sent = encapsulate(algorithm, fromHex(entry.publicKey));
    const answer = {
      id,
      ciphertext: toHex(sent.ciphertext),
      sharedSecret: toHex(sent.sharedSecret),
    };
    sent.free();
    return answer;
  });
  await postJson("/artifacts/wasm-cases.json", { cases: answers });
  return cases.length;
}

try {
  await loadWasm();
  await entropyChecks();
  liveFalconCheck();
  await loaderCheck();

  const rows = new Rows();
  const golden = await goldenVectors(rows);
  const cross = await crossRuntime(rows);
  await postJson("/results", { rows: rows.all });

  const failures = rows.all.flatMap((row) => row.failures);
  assert(failures.length === 0, `failed cases: ${failures.join(", ")}`);
  document.body.dataset.status = "passed";
  result.textContent = `${golden} golden and ${cross} cross-runtime cases passed`;
} catch (error) {
  document.body.dataset.status = "failed";
  result.textContent = `${error?.stack ?? error}`;
}

await fetch("/complete", { method: "POST" });
