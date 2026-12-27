---
type: decision
id: M3-Q31
module: M3
status: decided
raised_by: researcher
raised_on: 2026-12-23
blocks: [M3-T7.4]
recommendation: "A — one key each for Fahad, Hassan and Fawaz, on their own machines"
decision: "Version 1: B — Fahad holds all three keys, disclosed as simulated. Version 2: A — one key each for Fahad, Hassan and Fawaz"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-25
---
# Q31 — Who holds the three owner keys?

**Why it matters (plain words):** ADR 0015 says two of three must agree before the rules can change. If one person holds
all three keys, that is one person with extra steps. If two keys are lost, nobody can ever change the rules again, because
the contracts cannot be upgraded.

**Blocks:** T7.4 · **Does not block:** building or testing T5.2, which uses test keys

## Options
- **Option A — One key each: Fahad, Hassan, Fawaz.** · *Cost:* two people must be present for owner steps · *Risk:* a
  teammate is absent on the day; two of three still suffices.
- **Option B — Fahad holds all three, disclosed as simulated.** · *Cost:* none · *Risk:* the examiner asks what the
  multisig protects, and the honest answer is "nothing yet".
- **Option C — Two teammates and the supervisor.** · *Cost:* the supervisor's time · *Risk:* scheduling.

## Recommendation
**Option A**, because it is the only cheap option in which two different people really do have to agree.

## Decision
**Version 1: option B.** Fahad holds all three keys. The report and the demo must say so: the 2-of-3 mechanism is real, but
one person controls it. **Version 2: option A**, one key each for Fahad, Hassan and Fawaz. (Fahad Naseer, 2026-12-25)

_Replaces the first answer of the same day, which was option A from the start. Fahad removed the dependency on teammates for now._
Moving to version 2 needs no redeployment: the Safe can swap its owners.

Up: [[Open Questions for Fahad]] · Related: [[Decisions Log]], [[Specs/T5.2 - Role Assignment and Multisig Spec]]
