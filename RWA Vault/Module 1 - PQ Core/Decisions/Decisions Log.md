---
tags: [rwa-vault, m1, decisions]
updated: 2026-12-25
---
# M1 Decisions Log

A running record of decisions made for M1. Open items live in [[Open Questions for Fahad]]. The ADR is the source of truth; dates and reasoning are in each ADR file.

## Decided (ADR-only, no Question note)

| ADR | Decision | ADR status |
|---|---|---|
| [[ADR Index\|0002]] | The PQ primitive inventory is six, and M1 owns all six | Accepted |
| [[ADR Index\|0003]] | PQ implementation sources: vendored PQClean C + pure Rust | Accepted |
| [[ADR Index\|0004]] | Browser WASM target: `wasm32-unknown-unknown` with C shim | Accepted |
| [[ADR Index\|0005]] | Native Node bridge: N-API addon via napi-rs + CLI | Accepted |
| [[ADR Index\|0006]] | The M1 byte encoding contract | Accepted |
| [[ADR Index\|0007]] | Random source: OS CSPRNG natively, Web Crypto in WASM | Accepted |
| [[ADR Index\|0008]] | Supported platforms and M1 CI matrix | Accepted |
| [[ADR Index\|0009]] | Test-vector inventory and what "conformance" means | Accepted |
| [[ADR Index\|0010]] | Benchmark reference environments and measurement protocol | Accepted |
| [[ADR Index\|0011]] | ETHFALCON: pin the commit, and use NIST-compliant verifier | Accepted |

## Decided (Question notes)

| Question | Decision | Decided |
|---|---|---|
| [[Questions/Q01 - Where do the prebuilt addon binaries live\|Q01]] | D — no prebuilds for MS1; Rust mandatory; S3-05 descoped | 2026-11-22, Fahad Naseer |
| [[Questions/Q02 - Does the contract test run in Node only\|Q02]] | A — contract-equivalence test runs in Node only | 2026-11-22, Fahad Naseer |
| [[Questions/Q03 - SLH-DSA signing split across adapters\|Q03]] | B — keep native/WASM SLH-DSA sign split; S3-10 encodes it; fix deferred | 2026-11-24, Fahad Naseer |
| [[Questions/Q04 - Do the ACVP signature tests use a context string\|Q04]] | A — accept a context in test-only code; production keeps an empty context | 2026-12-25, Fahad Naseer |
| [[Questions/Q05 - How do we feed fixed randomness to Falcon for its KAT\|Q05]] | A — two test-only functions that take fixed randomness | 2026-12-25, Fahad Naseer |
| [[Questions/Q06 - What replaces the missing PQClean rsp files\|Q06]] | A — compare hashes with PQClean's published nistkat-sha256 | 2026-12-25, Fahad Naseer |
| [[Questions/Q07 - What must the second-opinion library match\|Q07]] | A — compare only what is repeatable, with the library unmodified | 2026-12-25, Fahad Naseer |
| [[Questions/Q08 - What does Foundry check for Falcon before T6\|Q08]] | A — structure only in T4; signature verification in T6 | 2026-12-25, Fahad Naseer |
| [[Questions/Q09 - Do we time native benchmarks with criterion or our own harness\|Q09]] | A — our own timing harness, one timing per operation | 2026-12-27, Fahad Naseer |
| [[Questions/Q10 - How do we get accurate timing in the browser\|Q10]] | A — isolated page, with the timer step recorded | 2026-12-27, Fahad Naseer |
| [[Questions/Q11 - How do we detect a 25 percent slowdown in CI\|Q11]] | A — base and new commit measured in one job, on one machine | 2026-12-27, Fahad Naseer |
| [[Questions/Q12 - Is T5 done if Falcon signing misses 500 ms on the phone\|Q12]] | A — done when measured and labelled met or breached | 2026-12-27, Fahad Naseer |
| [[Questions/Q13 - How is a benchmark machine fingerprinted\|Q13]] | A — the fingerprint definition in the T5 spec | 2026-12-27, Fahad Naseer |

Up: [[Module 1 - PQ Core]] · Related: [[Open Questions for Fahad]], [[ADR Index]]
