---
type: spec
task: T4
module: M1
status: draft
researcher: Claude (Researcher role)
depends_on: ["M1-T3", "ADR 0002", "ADR 0003", "ADR 0005", "ADR 0006", "ADR 0007", "ADR 0009", "Q03=B"]
tags: [rwa-vault, m1, t4, spec]
updated: 2026-12-25
---
# 🧭 T4 — Conformance: build spec (S4-01 → S4-18)

**For the [[Coder Agent]].** The acceptance criteria are in [[Tasks/T4 - Conformance]] and are not repeated here.
This note says how to build it. §2 lists places where the plan and the disk disagree; **rulings R1–R5 were
decided as recommended on 2026-12-25 (Q04 to Q08, option A).**

## 1. Objective

Prove that the six primitives in `packages/pq-core` give the published correct outputs, and that every runtime agrees.
The output is a runner, a frozen golden-vector set, a report, and a CI job. No production API changes.

**Claim allowed:** "we execute the published ACVP vector sets". **Claim not allowed:** any CAVP or CMVP certificate.
Falcon-512 is graded "KAT only — no CAVP exists" (ADR 0009).

**Out of scope:** the on-chain Falcon verifier (T6), benchmarks (T5), publishing binaries (T7).

## 2. Where the plan and the disk disagree

| # | Affects | Finding on disk | Ruling |
|---|---|---|---|
| **R1** ([[Questions/Q04 - Do the ACVP signature tests use a context string\|Q04]]) | S4-02, S4-04 | The plan selects "empty-context" ACVP groups, but ADR 0006 §3 records that the external-interface vectors are generated **with** a context string. `sign_deterministic` (`native/src/kat.rs`) has no context argument, so filtering on empty context may leave few or zero cases. | Add a context argument to the `kat`-only signing hook, and a `kat`-only verify hook with context. The production API stays fixed to an empty context. Count the cases first (§4.2). |
| **R2** ([[Questions/Q05 - How do we feed fixed randomness to Falcon for its KAT\|Q05]]) | S4-06, S4-10 | Falcon has no deterministic hook: `keygen_from_seed` and `sign_deterministic` return `UnsupportedAlgorithm`, and `with_kat_entropy` is `pub(crate)`. A DRBG in the test tree cannot reach the library, so the KAT cannot be reproduced. | Add two `kat`-only functions that take raw entropy **bytes** (§4.4). The DRBG stays in `native/tests/`, so ADR 0007 still holds. |
| **R3** ([[Questions/Q06 - What replaces the missing PQClean rsp files\|Q06]]) | S4-08 | There are no `.rsp` files in `native/vendor/pqclean`. The `pqcrypto-*` packages of PQClean carry none either: they ship `META.yml` with `nistkat-sha256` and `testvectors-sha256`. | Redefine Source C: regenerate the PQClean NIST-KAT output and compare its SHA-256 with `nistkat-sha256` at the vendored commit. |
| **R4** ([[Questions/Q07 - What must the second-opinion library match\|Q07]]) | S4-09 | "Byte-identical on every case" is not reachable. The `pqcrypto-*` API takes no seed (`keypair()`, `detached_sign(msg, sk)`), and the oracle has no SLH-DSA. | Compare what is deterministic: the verify verdict for signatures and the shared secret for decapsulation, on all five C-sourced primitives. Report SLH-DSA as "no differential oracle". |
| **R5** ([[Questions/Q08 - What does Foundry check for Falcon before T6\|Q08]]) | S4-14 | No Falcon verifier contract exists until T6, and T6 waits for S4-14. Foundry cannot verify a signature yet. | S4-14 loads each Falcon case and asserts count, lengths, header bytes and file hash. Signature verification is S6-04. |

R3 and R4 changed AC-S4-08 and AC-S4-09, and amend ADR 0009 Sources C and D through ADR 0032. R5 narrowed AC-S4-14.

**Also broken today, and needed by S4-13 and S4-15:** `browser-tests/run.mjs` and `acceptance.mjs` still use
`falconKeygen`, `falconSign` and `falconVerify`. `native/src/wasm.rs` now exports the generic `keygen`, `sign` and
`verify`, so the browser test fails before it opens a browser. Port it to the generic API first.

## 3. File layout

| Path (under `packages/pq-core/`) | Purpose | Committed |
|---|---|---|
| `vectors/manifest.json` | URL, pinned tag or commit, file list and SHA-256 for each source | yes |
| `scripts/fetch-vectors.mjs` | Download and check | yes |
| `vectors/fetched/` | Downloaded Sources A, B and C | **no**, add to `.gitignore` |
| `vectors/project/v1/*.json`, `SHA256SUMS` | Source E golden vectors | yes, frozen on merge |
| `native/tests/support/` | DRBG, ACVP and KAT parsers, `sm` adapter, result writer | yes |
| `native/tests/conformance_{mldsa,mlkem,slhdsa,falcon}.rs` | Runners, gated on `feature = "kat"` | yes |
| `native/tests/golden.rs` | Golden consumer (S4-11) | yes |
| `native/examples/gen_golden.rs` | Golden generator, `required-features = ["kat"]` | yes |
| `src/__tests__/golden.test.ts` | TypeScript consumer (S4-12) | yes |
| `browser-tests/` | WASM consumer and cross-runtime (S4-13, S4-15) | yes |
| `scripts/conformance-report.mjs` | Merge results, zero-case guard (S4-16, S4-17) | yes |
| `reports/conformance/` | `report.json`, `report.md`, partial results | per release only |

The Foundry consumer goes in `contracts/test/anchoring/FalconGoldenVectors.t.sol`. It needs one read-only
`fs_permissions` entry in `contracts/foundry.toml` for `../packages/pq-core/vectors/project/v1`.

New Rust packages (JSON, SHA-256, AES) are **dev-dependencies only**, pinned with `=`, and must build on Rust 1.81.

## 4. Work packages

### 4.1 Vectors (S4-01)
- Source A: `usnistgov/ACVP-Server`, tag `v1.1.0.43`, `gen-val/json-files/`, the eight sets listed in ADR 0009.
- Source B: `falcon512-KAT.req` and `.rsp` from the Round 3 submission package.
- Source D has no files: its manifest entry lists the pinned `pqcrypto-*` versions from `native/oracle/Cargo.toml`.
- Download to a temporary file, hash, then rename. On a mismatch, exit non-zero and leave nothing behind.
- A `--check` mode re-hashes existing files offline. This is what the one-byte-changed test uses.
- Pin the hashes from a first download that a person has reviewed. The script never writes hashes by itself.

### 4.2 ACVP parsers (S4-02, S4-03, S4-04)
Join prompt and expected results on `tgId` and `tcId`. A missing partner is a failure. Keep only the parameter sets in
ADR 0002, the external interface and pure signing. Count every skipped group with a reason.

| Set | Call | Compare |
|---|---|---|
| ML-DSA keyGen | `keygen_from_seed(seed)`, 32 bytes | `pk`, `sk` |
| ML-DSA sigGen | `sign_deterministic(…, rnd)`; deterministic groups use 32 zero bytes | signature |
| ML-DSA sigVer | `verify` | verdict equals `testPassed` |
| ML-KEM keyGen | `keygen_from_seed(d ‖ z)`, 64 bytes, `d` first | `ek`, `dk` |
| ML-KEM encapsulation | `encapsulate_with_m(ek, m)` | `c`, `k` |
| ML-KEM decapsulation | `decapsulate(dk, c)` | `k`, including implicit-rejection cases |
| SLH-DSA keyGen | `keygen_from_seed(skSeed ‖ skPrf ‖ pkSeed)`, 48 bytes | `pk`, `sk` |
| SLH-DSA sigGen | `sign_deterministic`; deterministic groups pass `PK.seed` as the randomiser | signature |
| SLH-DSA sigVer | `verify` | verdict equals `testPassed` |

- **First step:** print the number of cases per group and per context length. This settles R1 with evidence.
- In sigVer, `Err(MalformedSignature)` counts as a rejection only when the vector has a wrong-length signature. Any
  other error is a failure, not a "false".
- Key-check groups (`encapsulationKeyCheck`, `decapsulationKeyCheck`): **run them.** An earlier version of this line said to skip
  them, which was wrong: FIPS 203 §7.2 and §7.3 forbid running ML-KEM with an unchecked key. An invalid key gives
  `MalformedKey`. See the 2026-12-27 `RULING` in [[Threads/Thread - T4 Conformance]].
- SLH-DSA signing is slow. Run it in the optimised build and never in the addon (ADR 0005).

### 4.3 AES-256-CTR-DRBG (S4-05)
NIST's KAT generator: AES-256, no derivation function, 48-byte seed, `V` incremented big-endian. Lives in
`native/tests/support/` only. Test it alone, against a published sequence, before using it with Falcon.

The state is updated after **every** request, so one 88-byte draw is not the same as a 40-byte draw then a 48-byte draw.

### 4.4 Falcon KAT (S4-06, S4-07)
Two new hooks, `cfg(feature = "kat")` only (R2):

```rust
pub fn falcon_keygen_from_entropy(entropy: &[u8]) -> Result<(PublicKey, PrivateKey), PqError>; // 48 bytes
pub fn falcon_sign_from_entropy(sk: &PrivateKey, msg: &[u8], entropy: &[u8]) -> Result<Signature, PqError>; // 40 + 48
```

These sizes match the draws in the vendored `pqclean.c`: 48 for keygen; then a 40-byte nonce and a 48-byte seed for signing.
Add both names to `FORBIDDEN_NAMES` in `scripts/verify-no-kat-symbols.py`, and add `compile_fail` doctests in `lib.rs`.

For each `.rsp` entry: seed the DRBG, draw 48, keygen, compare `pk` and `sk`. Draw 40, draw 48, sign, compare with the
adapted `sm`. Then verify.

**Adapter.** The attached form is `sm = len(2, big-endian) ‖ nonce(40) ‖ msg ‖ esig`, where `esig = 0x29 ‖ compressed s`.
M1's form is `0x39 ‖ nonce(40) ‖ compressed s ‖ zeros`, exactly 666 bytes.
- Check `len`, the total length, the header and that the embedded message equals `msg`. Reject anything else.
- If the compressed value is longer than 625 bytes it cannot be padded to 666. Return a named error and report the
  entry. Never truncate it.
- The adapter's unit tests use hand-made inputs, not KAT entries.

⚠️ The Round 3 KAT was made with the unpadded reference code. We expect matching output, but it is not proven.
**Do entry 0 first.** If it differs, raise an `ASK`; do not adjust the adapter until it passes.

### 4.5 Upstream KATs and oracle (S4-08, S4-09)
Build to R3 and R4. The oracle stays a **separate process** (`native/oracle/`). It has the same C symbol names as our
build, so linking the two could silently test our code against itself. Extend its existing line format with an
expected-verdict field.

### 4.6 Golden vectors (S4-10 to S4-14)
One JSON file per primitive. Bytes are lowercase hex. Fields: `id`, `algorithm`, `seed`, `publicKey`, `privateKey`,
`message`, and either `signature` with `valid`, or `ciphertext` with `sharedSecret`. Include valid and invalid signatures.
- Seeds come from a fixed, labelled derivation. No clock and no OS randomness, so two runs give zero diff.
- The keys are public test keys. Say so in the files, and never use them anywhere else.
- After merge `v1` is frozen. A change means `v2`.

| Consumer | Can check |
|---|---|
| Rust with `kat` | regenerate everything byte for byte, then verify and decapsulate |
| TypeScript, native addon | verify, decapsulate |
| Browser WASM | verify, decapsulate |
| Foundry | structure of the Falcon cases (R5) |

The addon and WASM have no `kat` hooks by design, so they cannot regenerate keys or signatures.
Each consumer asserts `executed == manifest count`.

### 4.7 Cross-runtime (S4-15)
Both directions, all six primitives. Native SLH-DSA signatures come from the Rust crate, because the addon refuses to
sign them (Q03 = B, ADR 0005). For ML-KEM, "both directions" means one side encapsulates and the other decapsulates.
`run.mjs` limits uploads to 4 KiB; an SLH-DSA signature is 7,856 bytes, so raise the limit.

### 4.8 Report and guard (S4-16, S4-17)
Every runner writes one JSON result row: source, pinned version, vendored commit, algorithm, operation, target
(`native-linux`, `native-windows`, `wasm-chromium`), and pass, fail and skip counts. The emitter merges the rows and
copies the ADR 0009 table verbatim.

It exits non-zero on any failure, on a missing result file, or when **any expected algorithm and operation pair has
zero executed cases**. The expected list is written in the emitter. It is not derived from the results, or a missing
suite would pass unseen.

### 4.9 CI job `pq-conformance` (S4-18)
`ubuntu-24.04`. Restore the vector cache keyed on the manifest hash, then fetch and check. Run:

```bash
RUSTFLAGS="-C debug-assertions=on" cargo test --locked --release --features kat
```

Then run the oracle, golden, browser and report steps. Upload `reports/conformance/` only, never `.node` or `.wasm`.
The release build stays a separate job without `kat`. Replace the placeholder `test:cavp` script in `package.json`.

## 5. Build order

1. S4-01 fetch, then the R1 case count
2. Hooks for R1 and R2, with the symbol-scan update
3. S4-03, then S4-02, then S4-04
4. S4-05 → S4-07 → S4-06
5. S4-10, S4-11, **S4-14 early** (it unblocks T6), then S4-12
6. Port the browser test, then S4-13 and S4-15
7. S4-08 and S4-09
8. S4-16, S4-17, S4-18

## 6. Rules for the Coder

- A failing vector is a finding. Never skip it, edit it, or loosen the comparison.
- No `kat` name may appear in a release artefact. The CI scan must stay green.
- Assert exact error variants, never "it threw".
- If the standard, the vector and our code disagree, stop and raise an `ASK` in the T4 thread.

---

Up: [[M1 Task Board and Todo]] · Task: [[Tasks/T4 - Conformance]] · Source plan: [[Specs/M1 Task Breakdown]]
