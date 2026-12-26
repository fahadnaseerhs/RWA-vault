---
type: decision
id: M3-Q36
module: M3
status: decided
raised_by: debugger
raised_on: 2026-12-25
blocks: [M3-T7.1]
recommendation: "A — fix DBG-01 to DBG-05, then commit and push the feature branch"
decision: "A"
decided_by: "Fahad"
decided_on: 2026-12-27
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-27
---
# Q36 — When do we commit and push the Module 3 work?

**Why it matters (plain words):** The Module 3 work built since 2026-12-24 exists only on this computer: it is not committed or pushed. A disk problem
would lose it, and GitHub's automatic checks (CI) cannot be proven until it is pushed.

**Blocks:** AC-T7.1-5 (needs GitHub Actions) and the Researcher's verification of T7.1 · **Does not block:** fixing the defects

## Options
- **Option A — Fix DBG-01 to DBG-05 first, then commit and push to `feat/finance-modules`.** · *Cost:* the fixes come first · *Risk:* the work
  has no backup on GitHub until then.
- **Option B — Commit and push now, then push the fixes separately.** · *Cost:* none extra · *Risk:* the branch holds known defects for a
  while, listed in the report.
- **Option C — Commit locally now, push after the fixes.** · *Cost:* none extra · *Risk:* still no copy outside this computer.

## Recommendation
**Option A**, because the first CI run then tests the version we want to keep. Choose B if a backup matters more to you today.

## Decision
> **A.** DBG-01 to DBG-05 are fixed, so the work is committed and pushed to `feat/finance-modules`. Fahad runs the commands himself (2026-12-27).

Up: [[Open Questions for Fahad]] · Related: [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report]], [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]]
