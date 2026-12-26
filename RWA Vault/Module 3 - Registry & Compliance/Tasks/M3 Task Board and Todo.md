---
tags: [rwa-vault, m3, tasks, board]
status: in-progress
updated: 2026-12-23
---
# 📋 Module 3 — Master Task Board

> **The Done Rule:** A task is checkmarked ONLY when the Researcher verifies its acceptance criteria on disk.  
> Status and subtasks live inside each task note in `Module 3 - Registry & Compliance/Tasks/`.

| Group | Task Name | Status | Lead Agent | Unblocked By | Details & Thread |
|---|---|---|---|---|---|
| **T0** | [[Tasks/T0 - Interface PR\|Interface PR & Behavioural Spec]] | 🔵 In Progress (6/8) | 🧭 Researcher | D1, T0.8 (Fahad) | [[Specs/T0.8 - Consumer Sign-off Review\|T0.8 review]] · [[Threads/Thread - T0.7 Reserve Attestation Source\|Thread T0.7]] |
| **T1** | [[Tasks/T1 - Identity Layer\|Identity Layer (ONCHAINID + Registries)]] | ✅ Done (`61f2e90`) | ⌨️ Coder | Q01, Q02, Q03, Q27, Q28 | [[Threads/Thread - T1 Identity Layer\|Thread T1]] |
| **T2** | [[Tasks/T2 - Modular Compliance\|Modular Compliance (AssetLiveModule)]] | ✅ Done | ⌨️ Coder | Q04, Q06 | [[Threads/Thread - T2 Modular Compliance\|Thread T2]] |
| **T3** | [[Tasks/T3 - ERC-3643 Token\|ERC-3643 Permissioned Token]] | ✅ Done (T3.5 deferred) | ⌨️ Coder | Q08, Q10, Q16 | [[Threads/Thread - T3 ERC-3643 Token\|Thread T3]] · [[Specs/T3.5 - Second Asset and TokenFactory Note\|T3.5 note]] |
| **T4** | [[Tasks/T4 - AssetRegistry & Admission\|AssetRegistry & Admission Predicate]] | ✅ Done | ⌨️ Coder | Q13, Q14, Q15, Q17, Q18 | [[Threads/Thread - T4 AssetRegistry & Admission\|Thread T4]] |
| **T5** | [[Tasks/T5 - Wiring & Deployment\|Wiring & Deployment]] | 🔵 In Progress (2/4) | ⌨️ Coder | T5.4 Deploy screen | [[Specs/T5.2 - Role Assignment and Multisig Spec\|T5.2]] · [[Specs/T5.3 - Devnet Deployment and Smoke Spec\|T5.3]] |
| **T6** | [[Tasks/T6 - Provider Onboarding Console\|Provider Onboarding Console]] | 🔵 In Progress (3/6) | ⌨️ Coder | T6.4 screens | [[Threads/Thread - T6.1b Console Page\|Thread T6.1b]] · [[Specs/T6.2 - Unaided Rehearsal Protocol\|T6.2 go/no-go]] |
| **T7** | [[Tasks/T7 - Acceptance & MS1 Readiness\|Acceptance & MS1 Readiness Gate]] | 🔵 In Progress (1/4) | 🧭 Researcher | Push and green CI | [[Specs/T7 - Acceptance and MS1 Readiness Spec\|Spec]] · [[Threads/Thread - T7 Acceptance & MS1 Readiness\|Thread T7]] |
| **T8** | [[Tasks/T8 - Custodian Attestation Portal\|Custodian Attestation Portal]] | 🔵 In Progress (1/6) | ⌨️ Coder | Screen S1 | [[Specs/T8 - Custodian Attestation Portal Spec\|Spec]] · [[Threads/Thread - T8 Custodian Attestation Portal\|Thread T8]] |

---

## ▶️ Build order (Q19 = A, 2026-10-28)
T6.0 VERIFY → T6.2 protocol → ~~T1.1~~ → T4.1 → T2 → T3 → T5.1 → T6.1a → T6.3 → T6.1b → T7.

**⌨️ The Coder works from one page:** [[Specs/Coder Work Order - M3 remaining tasks|Coder work order]] (19 tasks in five batches, demo left out).

**Remaining order, version 1 (2026-12-25):** ⌨️ fix the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger's defects]], DBG-01 to DBG-05 first → 🐞 re-run → commit, push, CI → T5.3 public support → T7.3 → self-run → T7.4.
**Version 2:** T6.2 unaided run and one owner key per person (Q22, Q31).
Reasons: [[Specs/T7 - Acceptance and MS1 Readiness Spec|T7 spec §7]].

## ⚡ Active Execution Threads
1. **[[Threads/Thread - T7 Acceptance & MS1 Readiness]]** — start here.
2. **[[Threads/Thread - T5 Wiring & Deployment]]**
3. **[[Threads/Thread - T8 Custodian Attestation Portal]]**
4. **[[Threads/Thread - T6.1b Console Page]]**

Up: [[00 M3 Dashboard]] · Related: [[Decisions Log]], [[Open Questions for Fahad]]
