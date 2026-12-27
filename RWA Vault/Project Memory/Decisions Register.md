---
type: dashboard
tags: [rwa-vault, decisions, register, index]
updated: 2026-12-25
---
# 🗂️ Decisions Register — every decision in the project

> Index only. A decision's status and wording live in its own note (frontmatter `status`), and its reasoning in the ADR.
> Precedence when anything disagrees: **code → ADR → decision note → this register**. New decisions use
> [[_Templates/Template - Decision|Template - Decision]].

## ⏳ Open (1)
| ID | Question | Note |
|---|---|---|
| M1-Q14 | Which workstation is D2 and which Android phone is A1? | [[Q14 - Which machines are the fixed benchmark references]] |

## ⏸️ Deferred (1)
| ID | Question | Note |
|---|---|---|
| C11 | Production custodian selection | [[Open Questions - Custody & Tokenisation]] |

## ✅ Decided
| ID | Decision | ADR |
|---|---|---|
| [[Q36 - When do we commit and push the Module 3 work\|M3-Q36]] | A: commit and push now that DBG-01 to DBG-05 are fixed | none |
| M1 Stage 0 | Six primitives; PQClean C + `slh-dsa`; WASM target; N-API + `pqctl`; byte contract; RNG; platforms; vectors; benchmarks; ETHFALCON pin | `0002`–`0011` |
| M1-Q04 | A — accept a context in test-only code; production keeps an empty context (2026-12-25) — [[Q04 - Do the ACVP signature tests use a context string]] | none |
| M1-Q05 | A — two test-only functions that take fixed randomness (2026-12-25) — [[Q05 - How do we feed fixed randomness to Falcon for its KAT]] | none |
| M1-Q06 | A — compare hashes with PQClean's published nistkat-sha256 (2026-12-25) — [[Q06 - What replaces the missing PQClean rsp files]] | `0032` |
| M1-Q07 | A — compare only what is repeatable, with the library unmodified (2026-12-25) — [[Q07 - What must the second-opinion library match]] | `0032` |
| M1-Q08 | A — structure only in T4; signature verification in T6 (2026-12-25) — [[Q08 - What does Foundry check for Falcon before T6]] | none |
| M1-Q09 | A — our own timing harness, one timing per operation (2026-12-27) — [[Q09 - Do we time native benchmarks with criterion or our own harness]] | `0033` |
| M1-Q10 | A — isolated page, with the timer step recorded (2026-12-27) — [[Q10 - How do we get accurate timing in the browser]] | none |
| M1-Q11 | A — base and new commit measured in one job, on one machine (2026-12-27) — [[Q11 - How do we detect a 25 percent slowdown in CI]] | `0033` |
| M1-Q12 | A — done when measured and labelled met or breached (2026-12-27) — [[Q12 - Is T5 done if Falcon signing misses 500 ms on the phone]] | none |
| M1-Q13 | A — the fingerprint definition in the T5 spec (2026-12-27) — [[Q13 - How is a benchmark machine fingerprinted]] | `0033` |
| M3-Q01…Q16 | See [[Decisions Log|M3 Decisions Log]] (one row each) | `0012`–`0019`, `0025`, `0026` |
| M3-Q17 | 4 clauses + one custodian signer for MS1; insurer in Phase 2 (2026-10-28) — [[Q17 - Does the insurer co-sign at MS1, or after it]] | `0017` |
| M3-Q18 | Clause 1 verified off-chain for MS1; Tier 1 submitter; envelope hash anchored (2026-10-28) — [[Q18 - Where is the ML-DSA-65 signature checked for MS1]] | `0027` |
| M3-Q19 | Task 6 order: verify T6.0 → T6.2 protocol → T1–T5 → T6.1a (2026-10-28) — [[Q19 - What does the Coder do while T6 waits for T1-T5]] | none |
| M3-Q20 | Local-only work pushed; deleted PDF and PNGs restored (2026-10-28) — [[Q20 - Push the local-only work to GitHub]] | none |
| M3-Q21 | ADRs 0002–0027 Accepted; licence GPL-3.0 (2026-10-28) — [[Q21 - Accept the ADRs and settle the licence]] | `0001` |
| M3-Q22 | T6.2 — version 1: Fahad's self-run, reported as such; version 2: Hassan or Fawaz, unaided (changed 2026-12-25) — [[Q22 - Who runs the T6.2 unaided onboarding rehearsal]] | none |
| M3-merge | Merge PR #2 and PR #5 into `feat/finance-modules`; where they conflict, the feature branch wins. `feat/finance-modules` is the single working branch; `main` gets it only after the build passes and Fahad approves (2026-11-22, Fahad Naseer) — see [[Changelog]] 2026-11-22 | `0031` |
| M3-Q23 | onchain-id compiled unmodified with 0.8.17 for its folder only; our code 0.8.26 (2026-10-28) — [[Q23 - How do we compile the vendored onchain-id]] | none |
| C1 | Simulated custodian for the FYP | none |
| C2 | Operator never holds investor tokens | none |
| C3 | Agent powers governed (multisig, timelock) | `0015` |
| C4 | Investors self-custody (EOA) | none |
| C5 | 1 token = 1 **fine** gram, 18 decimals | `0020` |
| C6 | Redemption cash-settled; physical specified, not built | `0023` |
| C7 | Platform holds no money; fiat is an on-ramp seam | `0022` |
| C8 | Token = fractional title to an identified lot | `0024` |
| C9 | Stale reserve freezes minting only | `0021` |
| C10 | Non-custodial claim defended | none |
| M3-Q27 | B — lower `MAX_CLAIM_TOPICS` to 5. Hard cap, permanent (ADR 0025). Redeploy via `setClaimTopicsRegistry` if more needed (2026-11-12) | none |
| M3-Q28 | A — six guarantees; `test_RegistryVerificationMatchesHolders` is a consistency assertion, not a guarantee. Correct AC-T1-4 verb to "compiling" (2026-11-12) | none |
| M3-Q29 | PR #5 agent-role model and storage on `IdentityRegistry` (2026-11-22) — [[Q29 - Which IdentityRegistry agent model after the PR 5 merge]] | none |
| M3-Q30 | Practise on the local fork; demonstrate MS1 on public Arbitrum Sepolia (2026-12-25) — [[Q30 - Which network does the MS1 demo run on]] | none |
| M3-Q31 | Version 1: Fahad holds all three owner keys, disclosed; version 2: one key each (2026-12-25) — [[Q31 - Who are the three owners of the 2-of-3 multisig]] | none |
| M3-Q32 | Screens, not a command line, for every person; each module builds its own (changed 2026-12-26) — [[Q32 - Is the custodian portal a command line or a screen for MS1]] | none |
| M3-Q33 | A — Preview by default; send only with `--broadcast` (2026-12-25) — [[Q33 - Does m3-attest send only with --broadcast]] | none |
| M3-Q34 | A — Refuse it with `RecoverySameWallet` (2026-12-25) — [[Q34 - May a wallet be recovered to itself]] | none |
| M3-Q35 | A — Stop and raise an alarm until a person acknowledges it (2026-12-25) — [[Q35 - What happens when a voided slip is posted anyway]] | none |
| M3-Q37 | B — Signed transparency log with independent witnesses, production protocol (2026-12-25) — [[Q37 - How is the custodian slip book protected against tampering]] | none |
| M3-Q38 | Slip book protocol deferred until after the demo and after February 2027; stage 1 stays now (2026-12-26) — [[Q38 - When do we build the slip book protocol]] | none |
| M3-Q39 | A Deploy screen; rehearsal and deployment both through screens (2026-12-27) — [[Q39 - Are the contracts deployed by a command or a screen]] | none |
| M3-Q40 | One public copy, kept and improved; no trial copy (changed 2026-12-27) — [[Q40 - Do we deploy a test copy to the public network first]] | none |
| M3-Q41 | Connected dashboard before the public deployment; Module 3 closed for now (2026-12-27) — [[Q41 - Is the dashboard built before the public deployment]] | none |

## 🔎 Audits
- [[2026-10-27 - Decision Conflict Audit]]

Up: [[00 Dashboard - Project Command Center]] · Related: [[ADR Index]], [[_Templates/00 Vault Standard]]
