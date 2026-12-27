---
type: decision
id: M1-Q09
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — our own harness"
decision: "A — our own timing harness, one timing per operation"
decided_by: "Fahad Naseer"
decided_on: "2026-12-27"
adr: "0033"
tags: [rwa-vault, decision, m1, t5]
updated: 2026-12-27
---
# Q09 — Do we time native benchmarks with criterion or our own small harness?

**Why it matters (plain words):** ADR 0010 fixes exact warm-up and measured counts and asks for a p95. Criterion warms up by time and usually averages many runs into one sample, which hides the slow runs that a p95 is meant to show.

**Blocks:** S5-01, S5-10 · **Does not block:** S5-03 to S5-09

## Options
- **Option A — our own harness.** Time each operation once and keep every raw value. *Cost:* small. *Risk:* we maintain the timing code ourselves.
- **Option B — criterion.** Accept its sampling and reword ADR 0010 to match. *Cost:* small. *Risk:* the reported p95 is a p95 of averages.

## Recommendation
**Option A** (our own harness), because the p95 then describes single operations, which is what RQ1 reports.

**ADR or criteria affected:** amends ADR 0010, which names criterion.

## Decision
> **A, decided by Fahad Naseer on 2026-12-27.** The native benchmark uses a small harness of our own that times each operation once and keeps every raw value. Criterion is not used.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T5 - Benchmarks]], [[Specs/T5 - Benchmarks Build Spec]] (B1)
