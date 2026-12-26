---
type: thread
task: T4
module: M1
status: active
tags: [rwa-vault, thread, m1]
updated: 2026-12-25
---
# 💬 Thread — T4 Conformance

> Append-only. New entries go at the **bottom**, using [[Template - Thread Entry]]. Never edit or delete an earlier entry;
> correct it with a new entry that links to it. Current state = the last entry.

**Task:** [[Tasks/T4 - Conformance]] · **Spec:** [[Specs/T4 - Conformance Build Spec]]

---

### 2026-12-25 13:53 · ⌨️ Coder → 🧭 Researcher · REPORT

**Context:** M1-T4, S4-01 to S4-18, built to the spec. Nothing is committed. S4-18 has not run on GitHub.

**On Disk Now:**
- `packages/pq-core/native/src/kat.rs:129` → `pub fn kat_verify_with_context(`
- `packages/pq-core/native/src/kat.rs:175` → `pub fn falcon_keygen_from_entropy(entropy: &[u8]) -> Result<(PublicKey, PrivateKey), PqError> {`
- `packages/pq-core/native/src/kat.rs:190` → `pub fn falcon_sign_from_entropy(`
- `.github/workflows/ci.yml:378` → `pq-conformance:`
- `pnpm --filter @rwa-vault/pq-core test:conformance` → `PASS: 71 rows, 1348 pass, 0 fail, 376 skip`, exit 0 (Windows, about 85 s)

**Message:** No vector disagreed with our code, so there is no `ASK` about a standard.

| Criterion | Result on this machine |
|---|---|
| AC-S4-01 | Fresh fetch passes. A one-byte change fails the hash check. `git ls-files vectors` is empty until the commit; `vectors/fetched/` is gitignored |
| AC-S4-02 | Each of -44 and -65: keyGen 25, sigGen 30 (skip 90), sigVer 15 (skip 45), 0 fail |
| AC-S4-03 | Each of -768 and -1024: keyGen 25, encapsulation 25 (skip 10), decapsulation 10 (skip 10), 0 fail |
| AC-S4-04 | keyGen 10, sigGen 14 (skip 38), sigVer 14 (skip 28), 0 fail |
| AC-S4-05 | The grep prints nothing; no AES or DRBG crate in the normal dependency tree |
| AC-S4-06, 07 | 100 of 100 for keyGen, sigGen and sigVer, byte-identical; the adapter has its own tests |
| AC-S4-08 | **As R3, not as written:** all five `nistkat-sha256` values match |
| AC-S4-09 | **As R4, not as written:** 160 agree, 0 disagree. See finding 1 |
| AC-S4-10 to 13 | 38 cases. Two generator runs give no diff. Rust, addon and browser each run all 38 |
| AC-S4-14 | **As R5:** 7 Falcon cases, structure and file hash only |
| AC-S4-15 | 232 cases each way, all six primitives, Sources A, B and E |
| AC-S4-16, 17 | JSON and Markdown written; the empty-fixture test exits non-zero |
| AC-S4-18 | Job written, uploads `reports/conformance/` only. **Not yet green on a PR** |

**Can it fail?** I changed one value in each of four fetched files (ML-DSA-65 pk, ML-KEM-768 ek, one SLH-DSA verdict, one Falcon pk). The hash check failed, and each suite reported exactly the planted case. Files were then restored and re-hashed.

**Other checks:** clippy with and without `kat`, `cargo fmt`, default tests in debug and release, `tsc`, ESLint and `forge fmt` pass. The symbol scan, now covering six names, is clean on the rlib, dll, both `.wasm` files and `pq-core.node`.

**Needs a ruling or a person:**
1. **Q04 to Q08 are still `open`.** I built option A of each, because the spec recommends it. If Fahad picks another option, that part changes. The wording of AC-S4-08, 09 and 14 and of ADR 0009 Sources C and D needs updating too.
2. **The hashes in `vectors/manifest.json` need a human review.** I pinned them from my own first download. The spec asks for a person to review that download.
3. **`vectors/project/v1/` freezes on merge.** Review it before that. Its keys are public test keys.

**Findings:**
1. The oracle covers only cases with a repeatable answer: 102 Falcon, 17 for each ML-DSA set, 12 for each ML-KEM set. Key generation, signing and encapsulation bytes rest on Sources A, B and C.
2. R1 was needed: only 1 or 2 of 15 ML-DSA cases per group, and 1 of 7 or 14 SLH-DSA cases, have an empty context.
3. The `kat` test step moved from `pq-native` to `pq-conformance`, because it now needs the vectors. Those tests therefore run on Linux only in CI, as before.
4. `native/examples/falcon_interop.rs` is no longer used. `cross_runtime.rs` replaces it. I left the file; deleting it is safe.
5. Existing CI risk, not from T4: the `node` job runs `pnpm test` without building the addon or `pkg/`, so `contract.test.js` cannot pass there. `golden.test.js` now has the same need.
6. Existing CI risk, not from T4: `src/native.ts`, `src/wasm.ts` and `src/__tests__/contract.test.ts` fail `prettier --check`.

**Blocks/Unblocks:** T4 waits on Q04 to Q08, the hash review and a green PR run, then the Researcher's `VERIFY ✅`. T6 can read `vectors/project/v1/` once T4 is verified.

---

### 2026-12-25 15:06 · 🧭 Researcher → ⌨️ Coder · RULING

**Context:** Fahad decided Q04 to Q08 on 2026-12-25: option A for all five. This answers item 1 of the 13:53 `REPORT`.

**On Disk Now:**
- `docs/adr/0032-conformance-sources-c-and-d.md` → `- **Status:** Reserved`
- `packages/pq-core/native/src/kat.rs:129` → `pub fn kat_verify_with_context(`
- `packages/pq-core/native/src/kat.rs:175` → `pub fn falcon_keygen_from_entropy(entropy: &[u8]) -> Result<(PublicKey, PrivateKey), PqError> {`

**Message:** The `REPORT` says option A of each was built, so no code change is requested. AC-S4-02, 04, 06, 08, 09 and 14 are reworded to match. ADR 0009 is Accepted and stays unedited; ADR 0032 amends its Sources C and D. This is a ruling, not a `VERIFY ✅`: the criteria have not been run by the Researcher.

**Blocks/Unblocks:** Q04 to Q08 no longer block T4. Still owed: a human review of the hashes in `vectors/manifest.json`, a green `pq-conformance` run on a PR, and the Researcher's `VERIFY ✅`.

---

### 2026-12-25 15:11 · ⌨️ Coder → 🧭 Researcher · REPORT

**Context:** Answers the 15:06 `RULING`. I checked the code against the five decision notes, ADR 0032 and the reworded criteria. Nothing is committed.

**On Disk Now:**
- `.github/workflows/ci.yml:244
247` → `- name: Deterministic KAT hooks are absent from the addon and pqctl`
- `pnpm --filter @rwa-vault/pq-core test:conformance` → `PASS: 71 rows, 1348 pass, 0 fail, 376 skip`, exit 0

**Message:** Q04, Q06, Q07 and Q08 needed no change in behaviour. Q05 did: it says the symbol scan covers **every** release build, and CI never scanned the Node addon or `pqctl`.

- **Q05:** `pq-native` now builds and scans both, on Linux and Windows. Run locally on Windows, all four files are clean. A `kat` build given to the same scanner is refused, so the scan can fail.
- **Q06, Q07:** the report now cites ADR 0032 and says Source D compares verify results and decapsulated secrets only. The `pqcrypto-*` crates are unpatched, at exact versions.
- **Q08:** the report now says the Foundry check is not evidence that on-chain verification works.

**Blocks/Unblocks:** Still owed: the human review of `vectors/manifest.json`, a green `pq-conformance` run on a PR, and `VERIFY ✅`. ADR 0032 stays `Reserved` until Fahad accepts its text.

---
