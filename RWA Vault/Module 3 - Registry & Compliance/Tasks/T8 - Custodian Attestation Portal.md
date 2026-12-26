---
tags: [rwa-vault, m3, task]
type: task
id: M3-T8
status: in-progress
agent: researcher
progress: 1/6
updated: 2026-12-27
spec: "[[Specs/T8 - Custodian Attestation Portal Spec]]"
thread: "[[Threads/Thread - T8 Custodian Attestation Portal]]"
---
# 📋 Task Group T8 — Custodian Attestation Portal

> **Origin:** Identified during custody session (C1). Signing reserve attestations requires a distinct actor, role, and key hierarchy from provider onboarding (ADR 0015).

## Blockers (as of 2026-12-27)
None.

### Subtasks Checklist
- [ ] **T8.1** Research note: MS1 simulated custodian actor flow and signing ceremony.
- [x] **T8.2** ✅ ML-DSA-65 envelope generation and submission to `IReserveAttestationSource`.
- [ ] **T8.3** Custodian **screen** (S1), no command line for the custodian ([[Questions/Q32 - Is the custodian portal a command line or a screen for MS1|Q32]]). Spec: [[Specs/T6.4 - Screens Plan|Screens plan]]. The existing command code stays as its engine.
- [ ] **T8.4** On-chain key separation ensuring custodian key is distinct from platform operator key.
- [ ] **T8.5** **Derive and record `seq` per asset — an operational procedure, not code.** [[T0.7 - Reserve Attestation Source]] §4.1 rules that `seq` is a **per-asset** counter and explicitly **not** M2's envelope `nonce` (which is scoped per signer *and action*, and declared `bigint` with no width). Nothing on disk produces a per-asset sequence today, so T8 must define who derives it, from what record, and how a gap or a repeat is detected before submission. Named here rather than left inside the spec because **T8 is the task that has to produce the number**, and a missing procedure is invisible until the MS1 rehearsal and then blocks it.

- [ ] **T8.7** ⏸️ Slip book protocol (Q37), stages 2 to 5, with the ADR amending `0027`. **Deferred until after the demo and after February 2027** ([[Questions/Q38 - When do we build the slip book protocol|Q38]]). Stage 1 is in the current work order. Spec: [[Specs/T8.5 - Slip Book Protocol Implementation|T8.5 spec]].

### Before the custodian screen
- [ ] **T8.6** 🧭 Custodian research and the design of S1: written 2026-12-27, waits for Fahad's read-through. [[Specs/T8.6 - Custodian Research and Desk Design|T8.6 research]]. Feeds C11, the production custodian choice.

**Spec and acceptance criteria:** [[Specs/T8 - Custodian Attestation Portal Spec]]

Up: [[M3 Task Board and Todo]] · Thread: [[Threads/Thread - T8 Custodian Attestation Portal]]
