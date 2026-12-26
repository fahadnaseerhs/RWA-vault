---
type: decision
id: M3-Q35
module: M3
status: decided
raised_by: debugger
raised_on: 2026-12-25
blocks: []
recommendation: "A — stop and report an incident"
decision: "A — Stop, raise an alarm, sign nothing until a person acknowledges it"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-25
---
# Q35 — What should happen when a slip is cancelled, but someone posts it anyway?

**Why it matters (plain words):** The custodian can mark a signed slip `void` in the book, but the submitter may still hold the file, and the chain will accept it.
The book then says cancelled, the chain says accepted, and today the `book` command reports `IN_STEP`, so nobody notices.

**Blocks:** the T8 spec §6 table (it has no row for this case) · **Does not block:** DBG-02 (voiding a slip that is **already** on chain is refused either way)

## Options
- **Option A — Stop and report an incident.** `book` shows a named status, such as `VOID_BUT_POSTED`, and signing stops until a human
  looks. · *Cost:* one status, one spec row, tests, and a way to record that it was reviewed · *Risk:* work pauses until someone reviews it.
- **Option B — The chain wins, with a warning.** The slip counts as posted and work continues. · *Cost:* smaller · *Risk:* a reserve figure
  the custodian withdrew stays in force, and the warning can be missed.

## Recommendation
**Option A**, because the chain would be relying on a reserve statement that the custodian withdrew.

## Decision
**Option A.** (Fahad Naseer, 2026-12-25) Specified in [[Specs/T8 - Custodian Attestation Portal Spec|T8 spec]] §6 and AC-T8-12, status `VOID_SLIP_ON_CHAIN`.

Up: [[Open Questions for Fahad]] · Related: [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report]] §4, ASK-3, [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
