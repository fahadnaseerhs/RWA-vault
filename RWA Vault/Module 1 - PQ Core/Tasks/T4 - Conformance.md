---
type: task
id: M1-T4
module: M1
stage: 4
status: in-review
agent: coder
assignee: "Fahad Naseer (version 1, reassigned 2026-12-25)"
progress: 17/18
depends_on: [M1-T3]
unblocked_by: []
thread: "[[Threads/Thread - T4 Conformance]]"
spec: "[[Specs/T4 - Conformance Build Spec]]"
tags: [rwa-vault, m1, task]
updated: 2026-12-27
---
# 📋 T4 — Conformance

**In plain words:** prove standards conformance with NIST ACVP vectors, Falcon Round 3 KATs, differential oracles and golden vectors shared across every runtime. This is the largest stage (18 tasks), parser-heavy but low in conceptual risk.

## Blockers
| Blocker | Kind | Owner | Clears when |
|---|---|---|---|
| Debugger re-check of findings 1 to 5, 7 and ruling 3 | check | 🐞 Debugger | Recorded in the thread |
| S4-18 for the current code | task | ⌨️ Coder | Pushed, and `pq-conformance` is green on a PR |
| Text of ADR 0032 | decision | 👤 Fahad | ADR status is `Accepted` |
| Hashes in `vectors/manifest.json` | review | 👤 Fahad | Reviewed by a person, after the Source D edit |

## Subtasks
> Use the **external-interface** ACVP groups for ML-DSA and SLH-DSA, with each case's own context (Q04). Production keeps an empty context.

- [x] **S4-01** `vectors/manifest.json` + `fetch-vectors`: pinned and checksum-verified; no vector bytes committed
- [x] **S4-02** ACVP parser: ML-DSA keyGen / sigGen / sigVer (only the -44 and -65 groups)
- [x] **S4-03** ACVP parser: ML-KEM keyGen / encapDecap (-768 and -1024)
- [x] **S4-04** ACVP parser: SLH-DSA (SHA2-128s)
- [x] **S4-05** NIST AES-CTR-DRBG, in the **test tree only**
- [x] **S4-06** Falcon Round 3 KAT parser (`.req` / `.rsp`)
- [x] **S4-07** Adapter from attached (`sm`) to a detached 666-byte signature, with its own tests
- [x] **S4-08** PQClean upstream-KAT hash comparison (build-correctness evidence, Q06)
- [x] **S4-09** Differential tests against the `pqcrypto-*` crates: verify results and decapsulated secrets (Q07)
- [x] **S4-10** Golden-vector generator writing to `vectors/project/v1/` (frozen on merge)
- [x] **S4-11** Golden vectors consumed by the Rust tests
- [x] **S4-12** Golden vectors consumed by the TypeScript tests
- [x] **S4-13** Golden vectors consumed by the browser/WASM tests
- [x] **S4-14** Golden vectors consumed by the Foundry tests (Falcon only, structure only, Q08)
- [x] **S4-15** Bidirectional cross-runtime suite over all 6 primitives
- [x] **S4-16** Report emitter (JSON + Markdown) with the ADR 0009 evidence-grade table
- [x] **S4-17** Zero-case guard: a primitive with 0 executed cases fails the run
- [ ] **S4-18** CI job `pq-conformance`: reports only, never binaries

## Acceptance criteria (runnable by a third party)
Logged 2026-11-22 by the Researcher for assignee Hassan Attique. Every criterion runs from `packages/pq-core` on a clean checkout. The Researcher runs them and records output in a `VERIFY ✅` entry. T4 is `done` only when AC-S4-01 to AC-S4-18 all pass on disk. AC-S4-02, 04, 06, 08, 09 and 14 were reworded on 2026-12-25 to match Q04 to Q08. AC-S4-01, 02 and 03 were reworded on 2026-12-27 by the Researcher's `RULING`.

- **AC-S4-01 Vectors fetched, not committed (S4-01, ADR 0009 storage rule).** `vectors/manifest.json` lists Sources A, B and C, each with URL, pinned tag or commit, file list and SHA-256. Source D downloads no files: its entry lists the crate versions, `native/oracle/Cargo.lock` and that file's SHA-256, which `fetch-vectors --check` compares. `fetch-vectors` exits 0 on a fresh fetch and exits non-zero after one byte of a fetched file is changed (tested on a copy). `git ls-files vectors` shows no `.json`, `.req` or `.rsp` under the A/B/C paths; only `vectors/project/v1/` is committed.
- **AC-S4-02 ML-DSA parser (S4-02).** Runs the ML-DSA-44 and ML-DSA-65 groups of `keyGen`, `sigGen` and `sigVer` from the `FIPS204` files, using the external interface, no prehash, and each case's own context through `kat`-only hooks (Q04). The production API still accepts no context. Output shows pass, fail and skip counts per parameter set and operation.
- **AC-S4-03 ML-KEM parser (S4-03).** Runs ML-KEM-768 and ML-KEM-1024 `keyGen` and `encapDecap` from the `FIPS203` files, including the `encapsulationKeyCheck` and `decapsulationKeyCheck` groups: 10 cases for each check and parameter set, none skipped. A key that NIST marks invalid is refused with `MalformedKey`; every valid key is accepted. Output shows pass, fail and skip counts.
- **AC-S4-04 SLH-DSA parser (S4-04).** Runs SLH-DSA-SHA2-128s `keyGen`, `sigGen` and `sigVer` from the `FIPS205` files. Each case uses its own context through `kat`-only hooks (Q04). `sigGen` runs in the Rust test harness only, never in the addon (ADR 0005).
- **AC-S4-05 DRBG in the test tree only (S4-05, ADR 0007).** `grep -rn "ctr_drbg\|AesCtrDrbg" native/src src` returns nothing. The release dependency tree has no DRBG crate.
- **AC-S4-06 Falcon KAT parser (S4-06).** Reads `falcon512-KAT.req` and `falcon512-KAT.rsp` (Round 3) and runs every entry. The executed count equals the number of `count =` lines in the `.rsp`. Key generation and signing use the two `kat`-only entropy functions, and the symbol scan finds neither name in a release build (Q05).
- **AC-S4-07 Attached to detached adapter (S4-07).** For every KAT entry, the 666-byte detached signature equals the signature extracted from the attached `sm` form. A wrong-length input is rejected. Own tests exist for this adapter.
- **AC-S4-08 PQClean upstream KAT runner (S4-08).** Regenerates PQClean's NIST-KAT output with our build, for the five PQClean primitives, and compares its SHA-256 with `nistkat-sha256` at the vendored commit (Q06, ADR 0032). Any mismatch fails the run. Results are reported under Source C as a build-correctness check, not as standards conformance (ADR 0009).
- **AC-S4-09 Differential oracle (S4-09).** For the five PQClean primitives, every signature-verification and decapsulation case run from Sources A, B and C gives the same verify result or shared secret in the vendored build and the unmodified `pqcrypto-*` crates (Q07, ADR 0032). Any mismatch fails the run. The report states that SLH-DSA has no differential oracle.
- **AC-S4-10 Golden-vector generator (S4-10).** Writes `vectors/project/v1/`. Running it twice gives zero diff (deterministic). A checksum manifest is committed, and the file list is frozen on merge.
- **AC-S4-11 Rust consumes golden vectors (S4-11).** The Rust test suite asserts every case in `vectors/project/v1/`. Its case count equals the generator's count.
- **AC-S4-12 TypeScript consumes golden vectors (S4-12).** The TypeScript suite asserts every case. Its case count equals the generator's count.
- **AC-S4-13 WASM consumes golden vectors (S4-13).** The browser or WASM suite asserts every case. Its case count equals the generator's count.
- **AC-S4-14 Foundry consumes Falcon vectors (S4-14).** The Foundry suite loads every Falcon case and asserts the case count, lengths, header bytes and file hash (Q08). It does not verify signatures; S6-04 does that. This output unblocks T6.
- **AC-S4-15 Bidirectional cross-runtime suite (S4-15).** For all six primitives over Sources A, B and E: native-signed verifies in WASM, and WASM-signed verifies in native.
- **AC-S4-16 Report emitter (S4-16, ADR 0009).** Writes `reports/conformance/report.json` and `report.md`. The Markdown includes the ADR 0009 evidence-grade table verbatim. Falcon-512 is shown as "KAT only — no CAVP exists".
- **AC-S4-17 Zero-case guard (S4-17).** A run where any primitive executes 0 cases exits non-zero. Shown by running against an empty fixture set.
- **AC-S4-18 CI job `pq-conformance` (S4-18).** Runs on `ubuntu-24.04`. Uploads only the report. A grep of the workflow shows no upload of `*.node` or `*.wasm` files. Green on a PR.

---

Up: [[M1 Task Board and Todo]] · Hub: [[Module 1 - PQ Core]] · Thread: [[Threads/Thread - T4 Conformance]] · Prev: [[T3 - Runtime adapters]] · Next: [[T5 - Benchmarks]]
