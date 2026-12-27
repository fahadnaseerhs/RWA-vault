---
type: decision
id: M1-Q08
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — structure only in T4"
decision: "A — structure only in T4; signature verification in T6"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: none
tags: [rwa-vault, decision, m1, t4]
updated: 2026-12-25
---
# Q08 — What does Foundry check for Falcon before the T6 verifier exists?

**Why it matters (plain words):** T6 waits for the Foundry vectors in T4, but the contract that verifies Falcon is built in T6. If T4 must verify signatures on-chain, each task waits for the other.

**Blocks:** S4-14, and therefore T6 · **Does not block:** all other T4 subtasks

## Options
- **Option A — structure only in T4.** Foundry loads every Falcon case and checks the count, lengths, header bytes and file hash. Verification happens in S6-04. *Cost:* small. *Risk:* none for T4; the real check comes later.
- **Option B — move S4-14 into T6.** *Cost:* none. *Risk:* a vector format problem is found later, inside T6.

## Recommendation
**Option A** (structure only in T4), because it removes the circular wait and still finds format problems early.

**ADR or criteria affected:** none; narrows AC-S4-14.

## Decision
> **A, decided by Fahad Naseer on 2026-12-25.** In T4, Foundry checks the Falcon case count, lengths, header bytes and file hash. This is not evidence that on-chain verification works. T6 (S6-04) must verify the signatures on-chain, including the invalid cases.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T4 - Conformance]], [[Specs/T4 - Conformance Build Spec]] (R5)
