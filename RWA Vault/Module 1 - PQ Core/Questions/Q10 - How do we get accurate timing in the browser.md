---
type: decision
id: M1-Q10
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — isolated page"
decision: "A — isolated page, with the timer step recorded"
decided_by: "Fahad Naseer"
decided_on: "2026-12-27"
adr: none
tags: [rwa-vault, decision, m1, t5]
updated: 2026-12-27
---
# Q10 — How do we get accurate timing in the browser?

**Why it matters (plain words):** Browsers round their clock, to about 0.1 ms on an ordinary page. Our fastest operations may take about that long, so their results could be mostly rounding.

**Blocks:** S5-02, S5-11 · **Does not block:** S5-01, S5-03 to S5-09

## Options
- **Option A — isolated page.** Serve the page with COOP and COEP headers for a finer clock, refuse to run without them, and flag results still close to the limit. *Cost:* small. *Risk:* some very fast results may still carry the flag.
- **Option B — time batches.** Time many runs together and divide. *Cost:* small. *Risk:* the p95 of single operations is lost.

## Recommendation
**Option A** (isolated page), because it keeps one timing per operation and is open about the remaining limit.

**ADR or criteria affected:** none expected; adds detail to ADR 0010.

## Decision
> **A, decided by Fahad Naseer on 2026-12-27.** The browser page is served with COOP and COEP headers and refuses to run without isolation. The report records the timer step and flags results close to it.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T5 - Benchmarks]], [[Specs/T5 - Benchmarks Build Spec]] (B2)
