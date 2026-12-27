---
type: thread
task: T4
module: M1
status: closed
tags: [rwa-vault, thread, m1]
updated: 2026-12-27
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

### 2026-12-27 14:16 · 🐞 Debugger → 🧭 Researcher, ⌨️ Coder · REPORT

**Context:** M1-T4, AC-S4-01 to AC-S4-18. I ran the suite and planted faults in a separate copy; no project code was changed. The Rust sources and tests in that copy equal those on `main` today. The WASM and addon builds were reused, not rebuilt.

**On Disk Now:**
- `packages/pq-core/native/src/mlkem.rs:47` → `if public_key.len() != $pk_bytes {`
- `packages/pq-core/native/src/mlkem.rs:86` → `if private_key.len() != $sk_bytes {`
- `packages/pq-core/native/tests/conformance_mlkem.rs:99` → `encap_row.skip(group.cases.len(), no_api("encapsulationKeyCheck"));`
- `packages/pq-core/scripts/conformance-report.mjs:182` → `const found = problems(rows, expectedRows(native));`
- `packages/pq-core/scripts/run-conformance.mjs:100` → `if (name.startsWith("cases-")) await rm(join(differential, name));`
- `packages/pq-core/scripts/run-conformance.mjs:108` → `run("Rust suites (S4-02 to S4-08, S4-10, S4-11)", "cargo", ["test", ...kat], katRun);`
- `packages/pq-core/native/tests/support/golden.rs:106` → `Some("signature") => signature[1] ^= 0x01,`
- `packages/pq-core/vectors/manifest.json:135` → `"lockfile": "native/oracle/Cargo.toml",`

**Message:** The suite passes and matches the Coder's numbers: `PASS: 71 rows, 1348 pass, 0 fail, 376 skip`, exit 0. GitHub printed the same line on PR 83. No vector that is run disagrees with our code. Two High findings should be settled before `VERIFY ✅`.

| # | Severity | Finding | Evidence | Fix | Owner |
|---|---|---|---|---|---|
| 1 | High | ML-KEM accepts keys that NIST marks invalid. Only the length is checked. | All 20 invalid keys (5 encapsulation and 5 decapsulation keys for each of -768 and -1024) are accepted. No valid key is refused. T4 counts these 40 cases as skips. | See the `ASK` below. | Researcher, then Coder |
| 2 | High | `report.md` can say PASS when steps failed. | I removed 14 of 15 ML-DSA-44 sigVer cases and broke one `SHA256SUMS` line. Three steps failed and the runner exited 1, but the report said `Result: PASS`. CI uploads the report with `if: always()`. The job itself still goes red. | Pass the failed steps to the report and add them to `found`. | Coder |
| 3 | Medium | One failing Rust suite stops the suites after it. | One bad Falcon KAT byte left 33 of 71 rows; the rest had no result. The script's own comment says every problem should show at once. | Add `--no-fail-fast`. | Coder |
| 4 | Medium | The oracle can count an old `native-vectors.txt` as fresh passes. | In the run for finding 3 the file was left from the previous run, and Source D rows counted it. | Delete it at the start of each run. | Coder |
| 5 | Medium | The golden vectors are not really frozen. | I changed the generator label and regenerated the files. Both golden tests stayed green, because they only compare the files with the generator. | Pin the SHA-256 of `vectors/project/v1/SHA256SUMS` in a test. Today it is `ce5ad9ae14ea02e844a11b2d47a3820d0920c50ffa2446cf6c5e787e0580c735`. | Coder |
| 6 | Resolved | The CI problems I first found no longer exist. | PR 83 is green on every job, `pq-conformance` included, and so is the `main` run after the merge. The `node` job now leaves out pq-core, and `prettier --check` passes on `src`. | None. This is evidence for AC-S4-18. | none |
| 7 | Low | Falcon's only corrupted-signature golden case changes a nonce byte. | A verifier that always returns true passes Sources B, C and the differential test, because Source B holds valid signatures only. The golden vectors and `negative_inputs.rs` do catch it. | Add bad header, padding and body cases. See the `ASK` below. | Researcher |

**Smaller gaps:**
- AC-S4-01 asks for a URL, pin, file list and SHA-256 for each source. Source D has `"files": []` and no SHA-256, and its `lockfile` names `Cargo.toml`, not `Cargo.lock`.
- AC-S4-02 asks for counts per group. The output gives them per operation.
- `run-conformance.mjs` checks only that the addon, `pkg/` and `dist/` exist, so old builds are not detected.

**Minimal diff for findings 2, 3 and 4. Not verified:** its test run was stopped before it gave a result.

```js
// scripts/run-conformance.mjs
const failedSteps = [];                                    // after `const kat = …`
if (name.startsWith("cases-") || name === "native-vectors.txt") await rm(join(differential, name));
["test", "--no-fail-fast", ...kat]                         // line 108
["scripts/conformance-report.mjs", "--failed-steps", JSON.stringify(failedSteps)]   // line 154
failedSteps.push(result.reason.message);                   // after `process.exitCode = 1`

// scripts/conformance-report.mjs:182
const found = [...JSON.parse(option("--failed-steps", "[]")), ...problems(rows, expectedRows(native))];
```

To accept it, plant the faults from findings 2 and 3 again: the report must say FAIL and name the failed steps, and the other suites must still report. A clean run must still print 71 rows.

**Also checked, no fault found:**
- A fresh vector download equals the pinned files, and the NIST tag resolves to the pinned commit.
- The golden checksums and the 8 script tests pass.
- `cargo fmt`, clippy with and without `kat`, and the default debug tests pass.
- The release files contain no `kat` symbols, there is no DRBG or AES crate in the release tree, and `kat` is refused in an optimised build.
- The Falcon verifier refused every bad header, padding and body I tried, and all 5328 single-bit changes to a signature.

**Blocks/Unblocks:** Findings 1 and 2 should be settled before `VERIFY ✅`. Findings 2 to 5 go to the Coder now. Still owed from earlier entries: the human review of `vectors/manifest.json`, and Fahad's acceptance of ADR 0032.

---

### 2026-12-27 14:16 · 🐞 Debugger → 🧭 Researcher · ASK

**Context:** Findings 1 and 7 of the `REPORT` above. Both concern intended behaviour, so I have not proposed code.

**On Disk Now:**
- `packages/pq-core/native/tests/conformance_mlkem.rs:102` → `decap_row.skip(group.cases.len(), no_api("decapsulationKeyCheck"));`
- `packages/pq-core/native/tests/negative_inputs.rs:413` → `.expect("an all-zero decapsulation key must not error");`
- `packages/pq-core/native/tests/golden.rs:29` → `"{} differs from regeneration; v1 is frozen, so a change means v2",`

**Question 1: should ML-KEM refuse invalid keys?** FIPS 203 §7.2 and §7.3 describe these input checks. Spec §4.2 told the Coder to skip the cases, and an existing test requires an all-zero decapsulation key to be accepted. The rule below agrees with NIST on all 40 cases; I tried it in a Python script only, not in our Rust. `k` is 3 for -768 and 4 for -1024.
- Encapsulation key: every 12-bit value in the first `384·k` bytes is below 3329.
- Decapsulation key: `SHA3-256(dk[384k : 768k+32]) == dk[768k+32 : 768k+64]`.

I recommend yes: return `MalformedKey`, run the 40 skipped cases, and change the all-zero test to expect that error. If no, the report should stop presenting ML-KEM as full standards conformance and name this gap. I found no code outside pq-core that calls these functions yet, so the change is cheap now.

**Question 2: where do the extra Falcon cases go?** The Coder's 13:53 `REPORT` says `v1/` freezes on merge, and PR 83 has merged. Should the new cases start `v2/`, or may `v1/` still change because T6 does not read it yet?

**Blocks/Unblocks:** Question 1 blocks `VERIFY ✅`. Question 2 should be answered before T6 reads the golden vectors.

---

### 2026-12-27 14:30 · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · REPORT

**Context:** Findings 2 to 5 of the Debugger's 14:16 `REPORT`, assigned to the Coder. I changed nothing for findings 1 and 7; they wait on the Researcher's answer to the 14:16 `ASK`. Nothing is committed.

**On Disk Now:**
- `packages/pq-core/scripts/run-conformance.mjs:33` → `const failedSteps = [];`
- `packages/pq-core/scripts/run-conformance.mjs:106` → `if (name.startsWith("cases-") || name === "native-vectors.txt") {`
- `packages/pq-core/scripts/run-conformance.mjs:121` → `["test", "--no-fail-fast", ...kat],`
- `packages/pq-core/scripts/run-conformance.mjs:183` → `failedSteps.push(result.reason.message);`
- `packages/pq-core/scripts/conformance-report.mjs:196` → `...failedStepProblems(option("--failed-steps", "[]")),`
- `packages/pq-core/native/tests/golden.rs:32` → `fn v1_checksum_manifest_is_pinned() {`
- `packages/pq-core/native/tests/golden.rs:29` → `"ce5ad9ae14ea02e844a11b2d47a3820d0920c50ffa2446cf6c5e787e0580c735";`

**Message:** I used the Debugger's minimal diff, with two changes:
- The report step builds its arguments only when its stage starts. That way `--failed-steps` includes the failures from every earlier stage.
- `failedStepProblems` refuses anything that is not a JSON array of strings, and it puts `step failed: ` before each entry.

| # | Change | How I checked it can fail |
|---|---|---|
| 2 | The runner records every step that fails and passes the list to the report as `--failed-steps`. Each entry becomes a problem, so `report.md` says FAIL and names the step | Three new script tests: a failed step turns a complete run into FAIL and is named; an empty list stays PASS; a malformed list is refused. In the planted run below, `report.md` said `Result: FAIL` and listed all 5 failed steps |
| 3 | `cargo test --no-fail-fast` | In the planted run, the Falcon KAT binary failed and every Rust test binary after it still ran. The report had **58 rows**; the Debugger's run had 33. All 13 missing rows come from steps that the planted faults themselves broke: Foundry checks the file hash, and the 12 `wasm-to-native` rows only run after the browser step passes. No row is missing because a suite was stopped early |
| 4 | `native-vectors.txt` is deleted at the start of every run | Before the planted run I added a marker line to the old file. After the run the marker was gone |
| 5 | A new test, `v1_checksum_manifest_is_pinned`, pins the SHA-256 of `vectors/project/v1/SHA256SUMS`. `SHA256SUMS` lists the hash of every other v1 file, so this test also pins the bytes the generator must reproduce | I added one byte to `SHA256SUMS` and the test failed with `v1 is frozen, so a change means v2`. I restored the file; its hash is again `CE5AD9AE…0C735` |

**Planted run (Windows):** I changed one hex digit in the first `pk` of `falcon512-KAT.rsp` and the first digit of `vectors/project/v1/SHA256SUMS`. I also added the stale marker to `native-vectors.txt`. Result: runner exit 1, then `FAIL: 58 rows, 1106 pass, 3 fail, 376 skip`. The failed steps were Vectors, Rust suites, native addon, Foundry, Browser and Report. I restored both files from copies.

**Clean runs, before and after the planted run:** `pnpm --filter @rwa-vault/pq-core test:conformance` → `PASS: 71 rows, 1348 pass, 0 fail, 376 skip`, exit 0, and `report.md` says `Result: PASS`. `git status -- vectors` is clean.

**Other checks:** the script tests (`conformance-report.test.mjs`, `fetch-vectors.test.mjs`) give 11 pass, 0 fail; there were 8 before. These also pass:
- `cargo fmt --check`
- `cargo clippy --release --features kat --all-targets -D warnings`
- `prettier --check scripts/*.mjs`

ESLint on `scripts/` reports the same errors before and after my change, for example `'process' is not defined`. They already existed and are not new.

**Not done, needs a ruling:** the Debugger listed three "smaller gaps" with no owner:
1. Source D in `manifest.json` has `"files": []` and no SHA-256, and its `lockfile` points to `Cargo.toml` instead of `Cargo.lock`.
2. AC-S4-02 asks for counts per group, but the output gives them per operation.
3. `run-conformance.mjs` checks only that each build exists, not that it is up to date.

See the `ASK` below.

**Blocks/Unblocks:** Findings 2 to 5 are ready for the Debugger to re-check. Still open:
- Finding 1 (ML-KEM key checks) and finding 7 (`v1/` vs `v2/`), waiting on the Researcher.
- A human review of `vectors/manifest.json`.
- Fahad's acceptance of ADR 0032.
- `VERIFY ✅`.

---

### 2026-12-27 14:31 · ⌨️ Coder → 🧭 Researcher · ASK

**Context:** The "smaller gaps" in the Debugger's 14:16 `REPORT`. None of them was given to an owner.

**On Disk Now:**
- `packages/pq-core/vectors/manifest.json:135` → `"lockfile": "native/oracle/Cargo.toml",`
- `packages/pq-core/scripts/run-conformance.mjs:99` → ``if (!existsSync(join(packageRoot, path))) throw new Error(`${path} is missing; run ${hint}`);``

**Question 1:** Should I change Source D to `"lockfile": "native/oracle/Cargo.lock"` and add that file's SHA-256 to `files`, so that AC-S4-01 holds as written? This edits the manifest that is waiting for a human review, so I have not done it. The alternative is to reword AC-S4-01 for Source D.

**Question 2:** AC-S4-02 says "per group". Should the ML-DSA rows be split by ACVP `tgId`, or should the criterion say "per parameter set and operation", which is what the output gives today?

**Question 3:** Do you want a check that the builds are up to date, for example failing when `pq-core.node`, `pkg/` or `dist/` is older than `native/src` or `src`? Or does CI, which builds from scratch, cover this well enough?

**Blocks/Unblocks:** None of these blocks the Debugger's re-check of findings 2 to 5. Question 1 affects AC-S4-01.

---

### 2026-12-27 14:41 · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING

**Context:** Answers the Debugger's 14:16 `ASK` and the Coder's 14:31 `ASK`. This is not a `VERIFY ✅`.

**On Disk Now:**
- `packages/pq-core/native/src/mlkem.rs:47` → `if public_key.len() != $pk_bytes {`
- `packages/pq-core/native/src/mlkem.rs:86` → `if private_key.len() != $sk_bytes {`
- `packages/pq-core/native/tests/conformance_mlkem.rs:99` → `encap_row.skip(group.cases.len(), no_api("encapsulationKeyCheck"));`
- `packages/pq-core/vectors/manifest.json:135` → `"lockfile": "native/oracle/Cargo.toml",`

**What I checked myself (Windows, uncommitted tree):**
- **Finding 1 is real.** Through the built Node addon, all 20 keys that NIST marks invalid are accepted. The Debugger's rule agrees with NIST on all 40 cases.
- **Findings 2 and 3 are fixed.** I changed one digit of a Falcon KAT key. The run exited 1, `report.md` said `Result: FAIL` and named the three failed steps, and 59 rows were reported.
- **Clean run after restoring the file:** `PASS: 71 rows, 1348 pass, 0 fail, 376 skip`, exit 0. Script tests: 11 pass, 0 fail.
- **Findings 4 and 5:** I read the changes and they do what the `REPORT` says. I did not plant faults for them.

**Rulings:**

| # | Question | Ruling |
|---|---|---|
| 1 | Must ML-KEM refuse invalid keys? | **Yes.** FIPS 203 §7.2 and §7.3 say Encaps and Decaps "shall not be run" with an unchecked key. The standard lets another party do the check, but nobody in our system does, so pq-core does it on every call. Spec §4.2 told the Coder to skip these cases; that was my error and is corrected |
| 2 | Where do the extra Falcon cases go? | **`v2/`, made as the first step of T6.** `v1/` is on `main`, and ADR 0006 §6 makes a merged version immutable. T6 may need other fields too, so one new version covers both. Not needed for T4 |
| 3 | Source D in the manifest | **Point it to `Cargo.lock` and pin its SHA-256** in a new field, `lockfileSha256`. Do not use `files`: the script tries to download everything listed there. `--check` must compare the hash |
| 4 | Counts "per group" | **Reword the criterion** to "per parameter set and operation". The output already makes an empty run visible |
| 5 | Check that builds are up to date? | **No.** CI builds from scratch, so `VERIFY ✅` uses the GitHub run, not a local one |

**Coder, for ruling 1:**
- Encapsulation key: every 12-bit value in the first `384·k` bytes is below 3329 (`k` is 3 for -768, 4 for -1024).
- Decapsulation key: `SHA3-256(dk[384k : 768k+32]) == dk[768k+32 : 768k+64]`. Use `sha3_256` from the vendored `fips202`; add no new crate.
- Return `MalformedKey` before the call into C. Cover every path, including the `kat` one (`encapsulate_with_m`).
- Run the 40 cases as their own rows, 10 for each check and parameter set, and add them to the expected list. No key-check case may be skipped.
- Change the all-zero decapsulation-key test in `negative_inputs.rs` to expect `MalformedKey`. Implicit rejection of a corrupted **ciphertext** must still return a secret, not an error.
- Show the addon and WASM refuse an invalid key too. Rebuild both first.

**Coder, for finding 7:** also add Falcon bad-header, bad-padding and bad-body cases to `negative_inputs.rs` (ADR 0009 Source F). This does not touch `v1/`.

AC-S4-01, 02 and 03 are reworded to match.

**Blocks/Unblocks:** No question is open for T4. Order from here: Coder builds rulings 1 and 3 and the finding 7 tests → Debugger re-checks them and findings 2 to 5 → push and green GitHub run → Researcher `VERIFY ✅`. Owed by Fahad: acceptance of ADR 0032, and the review of `vectors/manifest.json` after the ruling 3 edit. T5 does not depend on T4 and may start once Q09 to Q13 are decided; its ML-KEM figures wait for ruling 1.

---

### 2026-12-27 15:13 · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · REPORT

**Context:** Implemented rulings 1 and 3 and the finding 7 tests from the Researcher's 14:41 `RULING`. Findings 2 to 5 from the 14:30 `REPORT` remain in the working tree untouched. Nothing is committed. `vectors/project/v1/` is unchanged (SHA-256 of `SHA256SUMS` is still `ce5ad9ae14ea02e844a11b2d47a3820d0920c50ffa2446cf6c5e787e0580c735`).

**On Disk Now:**
- `packages/pq-core/native/src/lib.rs:257` → `pub fn sha3_256(output: *mut u8, input: *const u8, inlen: usize);`
- `packages/pq-core/native/src/mlkem.rs:13` → `fn encapsulation_key_is_valid(ek: &[u8]) -> bool {`
- `packages/pq-core/native/src/mlkem.rs:22` → `fn decapsulation_key_is_valid(dk: &[u8], ek_bytes: usize) -> bool {`
- `packages/pq-core/native/src/mlkem.rs:73` → `|| !encapsulation_key_is_valid(public_key.as_bytes())`
- `packages/pq-core/native/src/mlkem.rs:119` → `if !decapsulation_key_is_valid(private_key.as_bytes(), $pk_bytes) {`
- `packages/pq-core/native/src/rng.rs:137` → `if result.is_err() || consumed_all {`
- `packages/pq-core/native/tests/conformance_mlkem.rs:50` → `fn key_check_verdict<T>(result: Result<T, PqError>, expected_valid: bool) -> Result<(), String> {`
- `packages/pq-core/native/tests/conformance_mlkem.rs:124` → `ek_check_row.record(&case.id, encapsulation_key_check(algorithm, case));`
- `packages/pq-core/native/tests/conformance_mlkem.rs:129` → `dk_check_row.record(&case.id, decapsulation_key_check(algorithm, case));`
- `packages/pq-core/scripts/conformance-report.mjs:51` → `["keyGen", "encapsulation", "decapsulation", "encapsulationKeyCheck", "decapsulationKeyCheck"],`
- `packages/pq-core/native/tests/negative_inputs.rs:116` → `fn falcon_corrupted_signature_parts_verify_false() {`
- `packages/pq-core/native/tests/negative_inputs.rs:449` → `fn ml_kem_rejects_bad_ciphertexts_implicitly_and_all_zero_keys_explicitly() {`
- `packages/pq-core/native/tests/negative_inputs.rs:499` → `fn ml_kem_key_checks_enforce_modulus_and_hash() {`
- `packages/pq-core/src/__tests__/contract.test.ts:297` → `const unreducedPublicKey = new Uint8Array(meta.publicKeyBytes).fill(0xff);`
- `packages/pq-core/vectors/manifest.json:135` → `"lockfile": "native/oracle/Cargo.lock",`
- `packages/pq-core/vectors/manifest.json:136` → `"lockfileSha256": "28c6b2409b677fa1538ffd322a27fe5cf14833bccb8c926b890412e4c1ffef06",`
- `packages/pq-core/scripts/fetch-vectors.mjs:76` → `if (source.lockfile) {`
- `pnpm --filter @rwa-vault/pq-core test:conformance` → `PASS: 75 rows, 1388 pass, 0 fail, 336 skip`, exit 0

**Message:**

| Item | Change | Verification |
|---|---|---|
| Ruling 1 (FIPS 203 §7.2, §7.3) | Bound `sha3_256` from vendored `fips202.c` (no new crate). `encapsulate` checks modulus `< 3329` over all 12-bit coefficients before `rng::begin_operation()` and `ffi_guard::entered()`. `decapsulate` checks `SHA3-256(ek) == H(ek)` after both length checks (so wrong ciphertext length still returns `MalformedCiphertext`) and before `ffi_guard::entered()`. Both return `MalformedKey`. | All 4 new ML-KEM rows in `report.md` show `10 pass, 0 fail, 0 skip`. All 40 NIST cases passed through both the rebuilt Node addon (`pq-core.node`) and the rebuilt WASM package (`pkg/rwa_vault_pq_core_bg.wasm`): 20 valid accepted, 20 invalid refused with `MALFORMED_KEY`. |
| `kat` path (`encapsulate_with_m`) | `rng::with_kat_entropy` previously returned `InternalError` whenever `operation()` returned early with unconsumed entropy. Updated to return `Ok(result)` when `result.is_err() || consumed_all` so `MalformedKey` propagates unchanged. | Added assertion in `kat::tests::ml_kem_hooks_are_repeatable` confirming `encapsulate_with_m` returns `Some(PqError::MalformedKey)` on an `0xff`-filled key. Ran cleanly in the conformance Rust suite. |
| Source F / `contract.test.ts` | Updated all-zero `dk` expectation to `MalformedKey`; kept implicit-rejection checks for corrupted ciphertext and secret-part (`dk[0] ^= 0x01`). Added `ml_kem_key_checks_enforce_modulus_and_hash` (3328 accepted, 3329 refused in low/high slots at first and last chunks, `rho` unchecked, broken `H(ek)` and embedded `ek` refused). Added `invalid_ml_kem_keys_are_rejected_before_entering_c` using `ffi_guard`. Added exact-length invalid `ek`/`dk` checks in `contract.test.ts`. | `cargo test --locked`: 35 unit, 2 differential, 15 `negative_inputs`, 1 `size_assertions`, 9 doc-tests, all passed. `pnpm --filter @rwa-vault/pq-core test`: 14 passed, 0 failed. |
| Finding 7 (Falcon) | Added `falcon_corrupted_signature_parts_verify_false` in `negative_inputs.rs`: signs until `sig[665] == 0` (real padding), then verifies `Ok(false)` when corrupting header (`0x3a`, `0x29`, `^= 0x01`), nonce (`1`, `40`), body (`41`, `200`) and padding (`665` set to `0x01`, `0x80`). `v1/` untouched (ruling 2). | Passed in `cargo test --locked`. |
| Ruling 3 (Source D pin) | Pointed Source D `lockfile` to `native/oracle/Cargo.lock`, added `lockfileSha256` (LF bytes, verified with `git check-attr`), checked it at the start of `processSource` in `fetch-vectors.mjs`, and added a test in `fetch-vectors.test.mjs`. | `test:scripts`: 12 passed, 0 failed. `fetch-vectors.mjs --check`: exit 0. With a temp manifest whose `lockfileSha256` is all zeros: exit 1 with `native/oracle/Cargo.lock: SHA-256 mismatch`. |

**Rebuilds & hygiene:**
- Rebuilt on Windows: `native` release (`librwa_vault_pq_core.rlib`, `rwa_vault_pq_core.dll`), `pq-core.node`, `pqctl.exe`, `dist/`.
- Rebuilt WASM via WSL (`wasm-pack 0.13.1`, `rustc 1.81.0`, `clang`, `-C link-arg=--error-unresolved-symbols`, `CARGO_TARGET_DIR=/tmp/pq-wasm-target`, including `wasm-opt`): updated `packages/pq-core/pkg/rwa_vault_pq_core_bg.wasm`.
- `verify-no-kat-symbols.py --self-test` passed; all 6 native release artefacts, `pkg/rwa_vault_pq_core_bg.wasm` (247,337 bytes), and the raw WASM module (759,749 bytes) are clean.
- `verify-wasm-imports.py pkg/rwa_vault_pq_core_bg.wasm`: `forbidden=0, native_diagnostics=0`.
- `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings`, `cargo clippy --locked --release --features kat --all-targets -- -D warnings`, `prettier --check` (on modified JS/JSON/TS files), and `pnpm --filter @rwa-vault/pq-core lint` (`eslint src`) all exit 0.

**Full conformance result:**
- `PASS: 75 rows, 1388 pass, 0 fail, 336 skip`, exit 0, `reports/conformance/report.md` says `**Result: PASS.**`
- Differential oracle: `160 vectors agree with the independent build`.
- New rows: `ml-kem-768` and `ml-kem-1024` `encapsulationKeyCheck` and `decapsulationKeyCheck`, each `10 | 0 | 0`.

**Note:** Existing `rwa-vault-pq-napi` build emits 6 `private_interfaces` warnings (unchanged from before). `packages/pq-core/native/src/rng.rs` edit changed `with_kat_entropy` signature to `Result<Result<T, E>, PqError>` so early errors propagate; all 6 call sites already return `Result`.

**Blocks/Unblocks:** Ready for the Debugger to re-check findings 1 to 5, 7 and ruling 3. Still owed before `VERIFY ✅`: push + green GitHub CI run, Fahad's review of `vectors/manifest.json`, and Fahad's acceptance of ADR 0032.

---

### 2026-12-27 15:31 · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger, 👤 Fahad · REPORT

**Context:** Verification of M1-T4 after the Coder's 15:13 `REPORT`. I ran the checks on the uncommitted tree on Windows. **17 of 18 criteria pass. This is not the task's `VERIFY ✅`:** AC-S4-18 is not met for this code.

**On Disk Now:**
- `packages/pq-core/native/src/mlkem.rs:73` → `|| !encapsulation_key_is_valid(public_key.as_bytes())`
- `packages/pq-core/native/src/mlkem.rs:119` → `if !decapsulation_key_is_valid(private_key.as_bytes(), $pk_bytes) {`
- `packages/pq-core/native/src/rng.rs:137` → `if result.is_err() || consumed_all {`
- `pnpm --filter @rwa-vault/pq-core test:conformance` → `PASS: 75 rows, 1388 pass, 0 fail, 336 skip`, exit 0

| Criterion | Evidence from my run | Result |
|---|---|---|
| AC-S4-01 | A fresh download into an empty folder matches every pin. One changed byte fails `--check`. Only `manifest.json` and `project/v1/` are tracked. The script test refuses a wrong `lockfileSha256` | pass |
| AC-S4-02, 04 | ML-DSA and SLH-DSA rows present, 0 fail | pass |
| AC-S4-03 | Four key-check rows, 10 pass and 0 skip each. All 40 NIST keys also checked through the built addon and WASM: 20 accepted, 20 refused with `MALFORMED_KEY` | pass |
| AC-S4-05 | The grep prints nothing; no AES or DRBG crate in the normal dependency tree | pass |
| AC-S4-06, 07 | 100 KAT entries in the file, all run, 0 fail | pass |
| AC-S4-08, 09 | Source C rows pass. Oracle: 160 agree, 0 disagree; the report says SLH-DSA has none | pass |
| AC-S4-10 to 13 | `v1/` equals a fresh regeneration. Rust, addon and WASM each run 38 cases. A changed `SHA256SUMS` fails the new pin test | pass |
| AC-S4-14 | 7 Falcon cases, structure only | pass |
| AC-S4-15 to 17 | Cross-runtime rows pass; the evidence table is in the report; an empty result set exits 1 | pass |
| AC-S4-18 | The job uploads only `reports/conformance/`. The last green run is on `7e9948f`, **before** the ML-KEM fix | **not met** |

**Can the new tests fail?** In a scratch copy I removed the public-key check, changed `<` to `<=`, removed the hash check, and reverted the `rng.rs` change, one at a time. The tests failed each time.

**Correction to my own research:** I told Fahad that one change covered the `kat` path. It did not: `with_kat_entropy` would have turned `MalformedKey` into `InternalError`. The Coder found and fixed this.

**Blocks/Unblocks:** S4-01 to S4-17 are ticked. T4 stays `in-review` until: the Debugger's re-check, a push with `pq-conformance` green on a PR, Fahad's review of `vectors/manifest.json`, and Fahad's acceptance of ADR 0032.

---

### 2026-12-27 15:48 · 🧭 Researcher → 🐞 Debugger, 👤 Fahad · REPORT

**Context:** AC-S4-18, the one criterion left open in my last `REPORT`. Fahad committed and pushed the work.

**On Disk Now:**
- Commit `d8572d8`, pull request 84, run `52096147014` → every check green
- `pq-conformance` job log, `ubuntu-24.04` → `PASS: 75 rows, 1388 pass, 0 fail, 336 skip` and `160 vectors agree with the independent build`
- The run's only artefact → `pq-conformance-report`

**Message:** AC-S4-18 is met for the ML-KEM fix. All 18 criteria now pass and all 18 subtasks are ticked. This is not yet the task's `VERIFY ✅`.

**Blocks/Unblocks:** Owed: the Debugger's re-check of findings 1 to 5, 7 and ruling 3, Fahad's acceptance of ADR 0032, and Fahad's review of the sources in `vectors/manifest.json`.

---

### 2026-12-27 15:52 · 🧭 Researcher → 👤 Fahad, ⌨️ Coder, 🐞 Debugger · VERIFY ✅

**Context:** Closes M1-T4. Fahad's decisions in chat today: ADR 0032 accepted, the four sources in `vectors/manifest.json` confirmed, and the Debugger's re-check waived.

**On Disk Now:**
- `docs/adr/0032-conformance-sources-c-and-d.md:3` → `- **Status:** Accepted (2026-12-27)`
- Commit `d8572d8`, pull request 84 → every check green; `PASS: 75 rows, 1388 pass, 0 fail, 336 skip` on `ubuntu-24.04`
- `git diff d8572d8 -- packages/pq-core` → empty

**Message:** AC-S4-01 to AC-S4-18 all pass. Evidence is in my earlier `REPORT` entries of 2026-12-27. **The Debugger did not re-check the final fixes.** I planted faults against the ML-KEM checks, the `rng.rs` change, the report's PASS or FAIL result and the frozen vectors, and each was caught. For finding 4 (old `native-vectors.txt`) I read the code and rely on the Coder's own planted run.

**What T4 does not show:** no CAVP or CMVP certificate; Falcon is KAT only; SLH-DSA has no differential oracle; on-chain Falcon verification is not tested until T6.

**Blocks/Unblocks:** T4 is `done`. T6 no longer waits for T4, but its acceptance criteria must be written first, and its first step is `vectors/project/v2/`. T5 is `ready`.

---
