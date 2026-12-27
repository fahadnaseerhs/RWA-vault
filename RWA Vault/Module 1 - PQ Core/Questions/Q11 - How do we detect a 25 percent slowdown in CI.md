---
type: decision
id: M1-Q11
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — old and new in one job"
decision: "A — base and new commit measured in one job, on one machine"
decided_by: "Fahad Naseer"
decided_on: "2026-12-27"
adr: "0033"
tags: [rwa-vault, decision, m1, t5]
updated: 2026-12-27
---
# Q11 — How do we detect a 25% slowdown when GitHub may change the CPU?

**Why it matters (plain words):** GitHub does not promise the same CPU each time. Comparing with a stored result could fail a release because the machine changed, not because our code became slower.

**Blocks:** S5-12 (regression check) · **Does not block:** all other T5 subtasks

## Options
- **Option A — old and new in one job.** Build both commits and measure them on the same machine, alternating. *Cost:* medium; the job takes about twice as long. *Risk:* noise remains, but it affects both sides.
- **Option B — compare with a stored result.** *Cost:* small. *Risk:* false alarms, and real slowdowns hidden by a faster machine.

## Recommendation
**Option A** (old and new in one job), because both sides then run on the same hardware.

**ADR or criteria affected:** clarifies ADR 0010.

## Decision
> **A, decided by Fahad Naseer on 2026-12-27.** The 25% check builds both commits and measures them on the same machine, alternating. It does not compare with a stored result.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T5 - Benchmarks]], [[Specs/T5 - Benchmarks Build Spec]] (B3)
