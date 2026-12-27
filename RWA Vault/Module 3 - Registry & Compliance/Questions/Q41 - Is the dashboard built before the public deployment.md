---
type: decision
id: M3-Q41
module: M3
status: decided
raised_by: researcher
raised_on: 2026-12-27
blocks: [M3-T5.3, M3-T7]
recommendation: "A"
decision: "A — connected dashboard first; Module 3 closed for now; public deployment afterwards"
decided_by: "Fahad Naseer"
decided_on: "2026-12-27"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-27
---
# Q41 — Do we build the connected dashboard before the public deployment?

**Why it matters (plain words):** The rehearsal worked, but it was tiring: three addresses, files loaded again and again, 21 paid approvals. A public deployment stays forever, so it is better done once, with the easy version.

## Options
- **Option A — Dashboard first, then public.** · *Cost:* the public demo waits · *Risk:* the closing rule's public point stays open.
- **Option B — Public now, dashboard later.** · *Cost:* the long way once more · *Risk:* mistakes with real, permanent contracts.

## Decision
**Option A.** (Fahad Naseer, 2026-12-27) The public deployment and live demo are deferred. Module 3 is closed for now on the practice rehearsal. The Coder builds the dashboard later.

**What "closed for now" means:** the closing rule ([[All Modules#When a module is closed]]) is **not** fully met. Points 3 (public network), 5 (accepted records) and 6 (recorded run) are open. They are listed in [[Tasks/T9 - Connected Dashboard]] and reopen with it.

Up: [[Open Questions for Fahad]] · Related: [[Specs/T9 - Connected Dashboard Research]], [[Q40 - Do we deploy a test copy to the public network first|Q40]], [[Decisions Log]]
