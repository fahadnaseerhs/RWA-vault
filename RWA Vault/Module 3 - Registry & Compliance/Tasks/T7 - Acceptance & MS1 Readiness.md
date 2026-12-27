---
tags: [rwa-vault, m3, task]
type: task
id: M3-T7
status: deferred
agent: researcher
progress: 2/4
updated: 2026-12-27
spec: "[[Specs/T7 - Acceptance and MS1 Readiness Spec]]"
thread: "[[Threads/Thread - T7 Acceptance & MS1 Readiness]]"
---
# 📋 Task Group T7 — Acceptance & MS1 Readiness Gate

> **Ownership:** Researcher verification.

## Blockers (as of 2026-12-27)
| Blocker                                 | Kind | Owner                                                  | Clears when  |
| --------------------------------------- | ---- | ------------------------------------------------------ | ------------ |
| Four ADRs still `Reserved`; D3 has none | task | 🧭 Researcher, then Fahad                              | AC-T7.3-1    |

> **Closing rule (Fahad, 2026-12-26):** Module 3 closes only when the gold registry and token are live on public Arbitrum Sepolia and shown through the screens (T5.3c, T6.4, T7.4), and the rest of [[All Modules#When a module is closed]] is met.

> **Changed 2026-12-27 ([[Questions/Q41 - Is the dashboard built before the public deployment|Q41]]):** Module 3 is closed for now on the practice rehearsal. The rule above is still open and returns with [[Tasks/T9 - Connected Dashboard|T9]].

### Subtasks Checklist
- [x] **T7.1** ✅ Full Foundry suite green (`forge test`), including invariant tests with $\ge 10,000$ runs.
- [x] **T7.2** ✅ Gas snapshot generated for mint, transfer, and admission paths.
- [ ] ⏸️ **T7.3** (deferred, Q41) All ADRs written, reviewed, and linked in [[ADR Index]].
- [ ] ⏸️ **T7.4** (deferred, Q41) MS1 dry-run: One physical gold lot onboarded and tokenised against live attested reserve, **on public Arbitrum Sepolia and shown through the screens** (Q30, T5.3c, T6.4).

**Spec and acceptance criteria:** [[Specs/T7 - Acceptance and MS1 Readiness Spec]]

Up: [[M3 Task Board and Todo]] · Thread: [[Threads/Thread - T7 Acceptance & MS1 Readiness]]
