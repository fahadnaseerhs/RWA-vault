---
tags: [rwa-vault, changelog, log]
updated: 2026-12-27
---
# 📜 Project Changelog

> **Protocol Rule:** Changelog entries are strictly one line per dated milestone with links to the corresponding Task Thread, ADR, or Commit.  
> *Full historical verbose essays are preserved without loss in:* [[_Archive/2026-10-27_pre_restructure/Changelog_legacy_full.md\|Changelog Legacy Archive]].

---

### 2026-12-27
- **2026-12-27:** Module 3 closed for now (Q41). Public deployment deferred until the connected dashboard (T9) is built; its research shows the deployment can go from 13 transactions to 1. → [[Thread - T9 Connected Dashboard|Thread T9]]
- **2026-12-27:** T5.3b done: Fahad rehearsed the whole M3 flow through the screens with real MetaMask; 999.9 Zaiver minted on the practice copy. → [[Threads/Thread - T5 Wiring & Deployment|Thread T5]]
- **2026-12-27:** M3 contract bytecode made the same on every computer (task 23a); confirmed in a clean clone, waiting for a GitHub run. → [[Threads/Thread - T5 Wiring & Deployment|Thread T5]]
- **2026-12-27:** M3 custodian desk (S1, task 22) and owner actions (S5, task 23) built; one lot went from weighing to minted tokens by screens only, on local copies with practice and Arbitrum Sepolia settings; waiting for the Debugger. → [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
- **2026-12-27:** M1 T4 Conformance done, Researcher VERIFY ✅; ADR 0032 accepted by Fahad. → [[Threads/Thread - T4 Conformance|Thread T4]]
- **2026-12-27:** M1 T4 pushed (`d8572d8`, pull request 84), all GitHub checks green; all 18 subtasks ticked, task still in review. → [[Threads/Thread - T4 Conformance|Thread T4]]
- **2026-12-27:** M1 T4: ML-KEM key checks built; Researcher confirmed 17 of 18 criteria; S4-18 waits for a push and a green GitHub run. → [[Threads/Thread - T4 Conformance|Thread T4]]
- **2026-12-27:** M3 screen fixes and Deploy screen pass the Debugger; seven more defects (DBG-26 to DBG-32) fixed; T5.3a, T5.4 and T6.1b closed with Fahad's permission. → [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report §11]]
- **2026-12-27:** M3 Researcher check: T8.1, T8.4 and T8.5 verified and closed; three Deploy screen questions ruled; stale notes corrected. → [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
- **2026-12-27:** M1 Q09 to Q13 decided, option A for all; T5 criteria reworded and ADR 0033 drafted. → [[Tasks/T5 - Benchmarks|T5]]
- **2026-12-27:** M1 T4: Researcher ruled on every Debugger and Coder question; ML-KEM key checks go to the Coder, no T4 question is open. → [[Threads/Thread - T4 Conformance|Thread T4]]
- **2026-12-27:** Token name chosen by Fahad: Zaiver (ZAIVER). → [[Threads/Thread - T5 Wiring & Deployment|Thread T5]]
- **2026-12-27:** Q40 changed by Fahad: one public copy, kept and improved, no trial copy. → [[Threads/Thread - T5 Wiring & Deployment|Thread T5]]
- **2026-12-27:** Screens renamed Moonlight, with silver, moon white and a moon in place of gold (Fahad). Layout unchanged. → [[Screen Design Guide]]
- **2026-12-27:** Deploy screen (S7, task 21b) built and DBG-19 to DBG-25 fixed (task 21a); proven in Chrome on a local copy of Arbitrum Sepolia, waiting for the Debugger. → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
- **2026-12-27:** Debugger clicked through the four M3 screens: all work, seven defects (DBG-19 to DBG-25) returned to the Coder; one approval now covers one wallet only. → [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report §10]]
- **2026-12-27:** Custodian research (T8.6) approved by Fahad; the seven public test addresses received. → [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
- **2026-12-27:** All GitHub checks green on `7e9948f` (pull request 83); T7.1 and task 20c verified and closed. → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
- **2026-12-27:** GitHub workflow order fixed for the `node` and `pq-conformance` jobs (task 20c), passing in a clean clone; waiting for a GitHub run. → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
- **2026-12-27:** M3 work pushed (`f15000e`). First GitHub run: contracts green, two jobs fail on build order (work order task 20c). → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
- **2026-12-27:** Investor approval and freeze screens built, submitter screen made ready for Arbitrum Sepolia, browser loader fault fixed; proven on local chains, waiting for the Debugger. → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
- **2026-12-27:** Researcher VERIFY ✅: T5.2, T7.2 and T8.2 done, batches 1 to 4 closed; T7.1 waits for GitHub's checks. Q36 decided. README rewritten. → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
- **2026-12-27:** Shared design package, restyled console and public gold registry page built on the local chain, waiting for Fahad's approval of the look; a Module 1 loader fault that breaks the console in browsers was found. → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
- **2026-12-27:** M3 Debugger defects DBG-01 to DBG-18 all fixed, re-checked and closed; uncommitted. → [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report §9]]

### 2026-12-27
- **2026-12-27:** Q39 and Q40 decided: a Deploy screen, and an early public test copy. Deploy screen, investor approval and custodian desk researched and specified. → [[Threads/Thread - T5 Wiring & Deployment|Thread T5]]

### 2026-12-26
- **2026-12-26:** M3 work order batches 1 to 4 re-checked by the Debugger and closed by Fahad: 15 of 15 pass, three new low defects (DBG-16 to DBG-18); uncommitted. → [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report §8]]
- **2026-12-26:** Screen Design Guide written for all modules: QORA black and gold, in the spirit of mindcorpus.org, nothing copied. → [[Screen Design Guide]]
- **2026-12-26:** Q38 decided: slip book protocol deferred until after the demo and after February 2027. → [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
- **2026-12-26:** Closing rule for every module: professional and complete, with screens and the public network where they apply. → [[All Modules#When a module is closed]]
- **2026-12-26:** Q32 changed: screens, not a command line, for every person, and each module builds its own. Six M3 screens specified. → [[Specs/T6.4 - Screens Plan|Screens plan]]
- **2026-12-26:** M3 public demo made explicit: gold registry on Arbitrum Sepolia with screens, as T5.3a to T5.3c, T6.4 and T7.4. → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]

### 2026-12-25
- **2026-12-25:** All remaining M3 Coder work gathered in one work order, demo tasks left out at Fahad's request. → [[Specs/Coder Work Order - M3 remaining tasks|Coder work order]]
- **2026-12-25:** Slip book protocol (Q37) researched for every module it touches; Q38 opened on when to build it; one new fault found in today's book. → [[Specs/T8.5 - Slip Book Protocol Implementation|T8.5 spec]]
- **2026-12-25:** M1 Q04 to Q08 decided, option A for all; T4 criteria reworded and ADR 0032 drafted. → [[Threads/Thread - T4 Conformance|Thread T4]]
- **2026-12-25:** Q37 decided: the custodian slip book becomes a signed transparency log with independent witnesses (production protocol); spec owed by the Researcher. → [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
- **2026-12-25:** M1 T4 Conformance built and handed to the Researcher, uncommitted: every published vector we run passes on every runtime; Q04 to Q08 and a CI run are still needed. → [[Threads/Thread - T4 Conformance|Thread T4]]
- **2026-12-25:** Debugger re-check of the M3 fixes: 12 of 13 confirmed, DBG-04 has one case left, two new low defects; Q33 to Q35 are ruled but not built. → [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report §7]]
- **2026-12-25:** Debugger's three M3 questions ruled: preview by default, no recovery into the same wallet, alarm when a void slip is on chain. → [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
- **2026-12-25:** Fahad owns the whole project for version 1; M1 Stages 4 and 5 reassigned to him; Hassan and Fawaz rejoin in version 2. → [[Team]]
- **2026-12-25:** Hassan and Fawaz dependency removed from M3 version 1: Fahad holds the owner keys and does a self-run; separate holders and the unaided rehearsal move to version 2 (Q22, Q31 changed). → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
- **2026-12-25:** M3 Debugger gate review: contracts hold (10,000-run invariants pass, multisig rehearsed on a fork); 13 tool and edge-case defects, five high, returned to the Coder. → [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report]]
- **2026-12-25:** Q32 decided: custodian uses a command line for MS1; screens later, after custodian research (T8.6). No Module 3 questions remain open. → [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
- **2026-12-25:** Q31 decided: Fahad, Hassan and Fawaz hold one owner key each (2-of-3). → [[Threads/Thread - T5 Wiring & Deployment|Thread T5]]
- **2026-12-25:** Q30 decided: practise on the local fork, demonstrate MS1 on public Arbitrum Sepolia. → [[Threads/Thread - T5 Wiring & Deployment|Thread T5]]

### 2026-12-24
- **2026-12-24:** M3 blockers B1–B5 and T5.2 built and handed to the Debugger, uncommitted: clean clone builds, commands work on Windows, submitter separate from agent, reserve source conforms, CI widened. → [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]

### 2026-12-23
- **2026-12-23:** M3 research for all remaining tasks written (T0.8, T3.5, T5.2, T5.3, T7, T8; T6.2 corrected); five MS1 blockers found, Q30–Q32 opened. → [[Specs/T7 - Acceptance and MS1 Readiness Spec|T7 spec]]

### 2026-11-22
- **2026-11-22:** M1 Stage 3 remainder and Stage 4 assigned to Hassan Attique (ASS01 HAS), Stage 5 to Fawaz Asif (ASS01 FAW); T4 and T5 acceptance criteria logged. → [[Thread - T3 Runtime adapters]], [[T4 - Conformance]], [[T5 - Benchmarks]]
- **2026-11-22:** GitHub default branch set to `feat/finance-modules`; `codex/module-1` deleted, history kept at tag `archive/codex-module-1`.
- **2026-11-22:** Build of `feat/finance-modules` repaired: 285 of 285 contract tests pass. Q29 decided (PR #5 agent model and storage). Pushed as 6a2c0ca and 137b640. PR #2 and PR #5 show as merged on GitHub. Merge to main still pending Fahad's approval.
- **2026-11-22:** PR #2 and PR #5 merged into `feat/finance-modules` (feature branch wins conflicts, per Fahad). Build still fails on the M3 test imports (`src/identity/interfaces`); fix pending before any merge to `main`. Local merge commits `d908166`, `fbe9823`, not yet pushed.

### 2026-11-11
- **2026-11-11:** M3 **T1.3** `ClaimTopicsRegistry` built: `KYC_TOPIC = 1` (Q24, ADR 0029), seeded in the constructor and impossible to empty, so `isVerified` can never become vacuously true; 14 tests, 8/8 mutants caught. T1.1 vendoring held: every onchain-id release pins `pragma 0.8.17`, which our 0.8.26 interfaces cannot import (Q23a to Fahad). Uncommitted. → [[Thread - T1 Identity Layer]]

---

### 2026-10-27
- **2026-10-27:** Vault standardized — locked templates in `_Templates/`, [[Decisions Register]], conflict audit ([[2026-10-27 - Decision Conflict Audit]]), Task 6 decisions Q17–Q22 opened, duplicate specs archived, agent rounds moved to `Threads/Rounds/`.
- **Vault Restructure & Master Protocol:** Restructured vault into Single Source of Truth architecture (Dashboards, Questions, Tasks, Threads, Specs). Established [[Agents/Protocol\|Agents Protocol]], [[00 Dashboard - Project Command Center]], and locked ADR index 0001–0026.
- **T0.6 Checkmarked:** Researcher verified `IAssetRegistry.sol` and `AssetRegistryMock` clean across 2 rounds with zero selector collisions. (See [[Threads/Thread - T0.6 AssetRegistry Interface\|Thread T0.6]], ADR `0019`).
- **M3 Decisions Q1–Q16 Complete:** All 16 Module 3 shaping decisions locked by Fahad. (See [[Module 3 - Registry & Compliance/Decisions/Open Questions for Fahad\|Questions Index]], ADRs `0012`–`0019`, `0025`, `0026`).
- **Custody Decisions Settled (C1–C10):** Settled token unit as fine gram (ADR `0020`), stale reserve freeze policy (ADR `0021`), zero-fiat custody seam (ADR `0022`), cash-settled redemption (ADR `0023`), fractional title (ADR `0024`). C11 deferred.
- **T6.0 Parity & Rulings Round 2:** Delivered Batch 2 rulings on 7 boundary conditions for `packages/types`; Ajv approved as devDependency. (See [[Threads/Thread - T6.0 Onboarding Schema & Parity\|Thread T6.0]]).
- **Fine Gram Unit Correction:** Fixed `GOLD_LOT_001` fixture in `packages/types` to 999.9 fine grams (`999.9e18`) per ADR 0020, eliminating a 31x ounce/gram valuation defect.

### 2026-10-26
- **M3 Interfaces Scaffolded:** Scaffolded ERC-3643 interfaces and abstract acceptance test suite in commit `0b2dd0e`.
- **M1 Stage 3 Complete:** Node N-API native bindings and WASM browser adapters merged in commit `7eb5fc8` (50/102 tasks done).

### Earlier Milestones
- **2026-10-25:** M1 Stage 2 complete (all 6 NIST algorithms implemented in pure Rust + vendored PQClean) in commit `e13b18a`.
- **2026-10-24:** M1 Stage 1 complete (Rust crate skeleton & Falcon vertical slice) in commit `afe574c`.
- **2026-10-20:** M0 Monorepo & Devnet foundation initialized in commit `cd644a6`.

---

Up: [[Project Memory]] · Related: [[00 Dashboard - Project Command Center]]
