---
type: decision
id: M1-Q12
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — done when measured and labelled"
decision: "A — done when measured and labelled met or breached"
decided_by: "Fahad Naseer"
decided_on: "2026-12-27"
adr: none
tags: [rwa-vault, decision, m1, t5]
updated: 2026-12-27
---
# Q12 — Is T5 done if Falcon signing takes longer than 500 ms on the phone?

**Why it matters (plain words):** The acceptance criterion says it must be under 500 ms. ADR 0010 says a miss is a finding to publish. Under the first reading, a slow phone would leave T5 open forever and tempt us to re-run until it passes.

**Blocks:** S5-12, closing T5 · **Does not block:** all other T5 subtasks

## Options
- **Option A — done when measured and labelled.** The report says `met` or `breached`. The 2 MB and 25% checks still fail the build. *Cost:* none. *Risk:* none for honesty; a breach must be explained in the thesis.
- **Option B — done only when under 500 ms.** *Cost:* unknown, because it may need optimisation work. *Risk:* T5 and the T7 release can be blocked by one phone.

## Recommendation
**Option A** (done when measured and labelled), because it follows ADR 0010, and thresholds fixed in advance only mean something if a miss can be reported.

**ADR or criteria affected:** none; rewords AC-S5-12(a).

## Decision
> **A, decided by Fahad Naseer on 2026-12-27.** T5 is done when Falcon signing on A1 is measured and labelled `met` or `breached`. A breach is published as a finding. The 2 MB and 25% checks still fail the build.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T5 - Benchmarks]], [[Specs/T5 - Benchmarks Build Spec]] (B4)
