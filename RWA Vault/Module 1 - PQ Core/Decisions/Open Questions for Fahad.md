---
type: dashboard
tags: [rwa-vault, m1, decisions, index]
updated: 2026-12-25
---
# 🎯 M1 Open Questions

> Index only. Each question's status and answer live in its own note in `Questions/` (frontmatter `status`).
> Format: [[_Templates/Template - Decision|Template - Decision]]. Decided answers are listed in [[Decisions Log]].

| # | Question | Recommendation | Blocks |
|---|---|---|---|

| [[Questions/Q01 - Where do the prebuilt addon binaries live\|Q01]] | Where do the prebuilt addon binaries live? | **Decided: D** — no prebuilds for MS1, Rust mandatory | ~~S3-05~~ (descoped) |
| [[Questions/Q02 - Does the contract test run in Node only\|Q02]] | Does the contract-equivalence test run in Node only, or also in a real browser? | **Decided: A** — Node only | S3-10, S3-13 unblocked |
| [[Questions/Q04 - Do the ACVP signature tests use a context string\|Q04]] | Should the ACVP signature tests run cases that carry a context string? | **Decided: A** — accept a context in test-only code | — |
| [[Questions/Q05 - How do we feed fixed randomness to Falcon for its KAT\|Q05]] | How do we feed Falcon fixed randomness so its official answers can be reproduced? | **Decided: A** — two test-only functions | — |
| [[Questions/Q06 - What replaces the missing PQClean rsp files\|Q06]] | What replaces the PQClean `.rsp` files, which we do not have? | **Decided: A** — compare hashes | — |
| [[Questions/Q07 - What must the second-opinion library match\|Q07]] | What must the second-opinion library (`pqcrypto-*`) match? | **Decided: A** — compare what is repeatable | — |
| [[Questions/Q08 - What does Foundry check for Falcon before T6\|Q08]] | What does Foundry check for Falcon before the T6 verifier exists? | **Decided: A** — structure only in T4 | — |
| [[Questions/Q09 - Do we time native benchmarks with criterion or our own harness\|Q09]] | Do we time native benchmarks with criterion or our own small harness? | A — our own harness | S5-01, S5-10 |
| [[Questions/Q10 - How do we get accurate timing in the browser\|Q10]] | How do we get accurate timing in the browser? | A — isolated page | S5-02, S5-11 |
| [[Questions/Q11 - How do we detect a 25 percent slowdown in CI\|Q11]] | How do we detect a 25% slowdown when GitHub may change the CPU? | A — old and new in one job | S5-12 (regression check) |
| [[Questions/Q12 - Is T5 done if Falcon signing misses 500 ms on the phone\|Q12]] | Is T5 done if Falcon signing takes longer than 500 ms on the phone? | A — done when measured and labelled | S5-12, closing T5 |
| [[Questions/Q13 - How is a benchmark machine fingerprinted\|Q13]] | Which fields and RAM sizes identify a benchmark machine? | A — the definition in the spec | S5-06, S5-07, S5-08 |
| [[Questions/Q14 - Which machines are the fixed benchmark references\|Q14]] | Which workstation is D2 and which Android phone is A1? | D2: Fahad's current workstation, if it stays available to the end. A1: no recommendation, because the phones the team owns are not known | the first real D2 and A1 runs, closing T5 |

Up: [[Module 1 - PQ Core]] · Related: [[Decisions Log]]
