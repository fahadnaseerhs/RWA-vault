---
type: decision
id: M3-Q38
module: M3
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: [M3-T8.7]
recommendation: "B — stage 1 now, MS1 demo, then stages 2 to 6"
decision: "Deferred: stages 2 to 6 are built after the demo and after February 2027; stage 1 stays now"
decided_by: "Fahad Naseer"
decided_on: "2026-12-26"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-26
---
# Q38 — When do we build the slip book protocol?

**Why it matters (plain words):** [[Questions/Q37 - How is the custodian slip book protected against tampering|Q37]] fixed *what* we build. It adds two contracts and three services, so
building all of it first moves the MS1 demo back. It can also be added after the demo: the owner can install the new source without replacing the token or the registry.

**Blocks:** stages 2 to 6 of the [[Specs/T8.5 - Slip Book Protocol Implementation|T8.5 spec]] · **Does not block:** stage 1, DBG-04, Q33 to Q35

## Options
- **Option A — All of it before the MS1 demo.** · *Cost:* the demo waits for every stage · *Risk:* a large change lands just before the first gate.
- **Option B — Stage 1 now, then the MS1 demo, then stages 2 to 6.** · *Cost:* the slip format changes after the demo · *Risk:* at the demo the last line of
  the book is still unprotected, and we must say so.
- **Option C — Stages 1 to 4 before the demo, 5 and 6 after.** · *Cost:* most of A's delay · *Risk:* the demo shows witnesses but no monitor.

## Recommendation
**Option B.** It changes the order, not the protocol: every step of Q37 is still built. Stage 1 is needed now because it fixes a fault found today.

## Decision
**Deferred until after the demo and after February 2027.** (Fahad Naseer, 2026-12-26) This is option B with a later date.

- Stage 1, the slip book lock, stays in the current work because it fixes a fault and is already mostly written.
- Until then, the last line of the slip book is unprotected and there are no witnesses. Say so at the demo.
- It adds a contract later without replacing the token or the registry.
- Researcher's reading, to correct if wrong: since it is deferred, it does not hold up closing Module 3 version 1.

Up: [[Open Questions for Fahad]] · Related: [[Specs/T8.5 - Slip Book Protocol Implementation|T8.5 spec]], [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
