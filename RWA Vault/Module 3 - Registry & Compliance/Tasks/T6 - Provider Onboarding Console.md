---
tags: [rwa-vault, m3, task]
type: task
id: M3-T6
status: done
agent: researcher
progress: 5/6
unblocked_by: ["Q09=B", "Q12=a"]
thread: "[[Threads/Thread - T6.0 Onboarding Schema & Parity]]"
spec: "[[Specs/T6 - Provider Onboarding Console]]"
updated: 2026-12-27
---
# 📋 Task Group T6 — Provider Onboarding Console

> **Decisions Applied:** Q9=B (UI in `apps/ops-console`, Foundry script first, ADR 0026), Q12=a (Internal operator console for MS1).  
> Status lives in frontmatter.

## Run order (Q19 = A, 2026-10-28)
1. 🧭 Researcher `VERIFY` of T6.0 → 2. 🧭 write the T6.2 rehearsal protocol → 3. ⌨️ T1.1 → T4.1 → T2 → T3 → T5.1 → 4. ⌨️ T6.1a → T6.3 → T6.1b.

## Blockers (as of 2026-12-27)
| Blocker | Kind | Owner | Clears when |
|---|---|---|---|
| Real envelope path needs M2 codec/verifier (skeleton today) | external | M2 | M2 T3/T4 — until then the fixture envelope + banner (ADR 0017) |
| AC-T6.4-8, public half: S2 to S6 in public | deferred | 👤 Fahad | T5.3c, after [[Tasks/T9 - Connected Dashboard\|T9]] |
| Unaided run by Hassan or Fawaz | external | version 2 | [[Questions/Q22 - Who runs the T6.2 unaided onboarding rehearsal\|Q22]]; does not block MS1 version 1 |

### Subtasks Checklist
- [x] **T6.0** ✅ Shared onboarding schema (`packages/types/src/onboarding.ts`, `schema/onboarding-input.schema.json`) and Ajv parity harness. Verified by the Researcher 2026-10-28 (see [[Threads/Thread - T6.0 Onboarding Schema & Parity]]).
- [x] **T6.1a** ✅ Onboarding command (`pnpm m3:onboard`: off-chain clause-1 verify + `contracts/script/OnboardAsset.s.sol`) and `VerifyWallet.s.sol`. Spec: [[Specs/T6.1a - Onboarding Script Spec]]. *(Ready: T5.1 verified 2026-10-28)*.
- [x] **T6.1b** ✅ UI page in `apps/ops-console` (React 18 + Vite + Viem per ADR 0026). Verified 2026-12-27 by the 🐞 Debugger with Fahad's permission; [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report §11]].
- [x] **T6.4** ✅ A screen for every person, on public Arbitrum Sepolia. Spec: [[Specs/T6.4 - Screens Plan|Screens plan]]. S1, the custodian, is T8.3.
  - [x] S2 Submitter: post the slip (Fahad's practice rehearsal, 2026-12-27)
  - [x] S3 Platform agent: register, admit, mint, freeze (on the practice chain, 2026-12-27)
  - [x] S4 KYC officer: approve an investor (on the practice chain, 2026-12-27)
  - [x] S5 Three owners: approve owner actions, 2 of 3 (Fahad's practice rehearsal, 2026-12-27)
  - [x] S6 Public gold registry page, read-only (on the practice chain, 2026-12-27)
  - S7 Deploy screen is T5.4
- ~~**T6.5**~~ One dashboard for all screens: now its own group, [[Tasks/T9 - Connected Dashboard|T9]].
- [ ] ⏸️ **T6.2** Unaided onboarding rehearsal (**version 2**: Hassan or Fawaz; version 1 has Fahad's self-run instead, per [[Questions/Q22 - Who runs the T6.2 unaided onboarding rehearsal|Q22]]); protocol written: [[Specs/T6.2 - Unaided Rehearsal Protocol]]; runs after T6.1a; documented in `docs/reports/M3-onboarding-rehearsal.md`.
- [x] **T6.3** ✅ Acceptance bypass test `contracts/test/registry/BypassTest.t.sol` (direct-contract bypass attempts rejected on-chain).

Up: [[M3 Task Board and Todo]] · Thread: [[Threads/Thread - T6.0 Onboarding Schema & Parity]] · [[Threads/Thread - T6.1a Onboarding Command]] · [[Threads/Thread - T6.1b Console Page]]
