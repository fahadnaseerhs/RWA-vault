---
type: decision
id: M3-Q40
module: M3
status: decided
raised_by: researcher
raised_on: 2026-12-27
blocks: [M3-T5.3]
recommendation: "A"
decision: "A — yes, an early test copy, made with the Deploy screen"
decided_by: "Fahad Naseer"
decided_on: "2026-12-27"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-27
---
# Q40 — Do we put a test copy on the public network before the real one?

**Why it matters (plain words):** A deployed contract cannot be edited. A test copy finds network problems early, but it stays public forever and must not be mistaken for the real one.

## Options
- **Option A — Yes, a throwaway test copy first, then a clean one.** · *Cost:* some free test ETH · *Risk:* two copies to keep apart.
- **Option B — No, only one deployment.** · *Cost:* none · *Risk:* network problems appear on demo day.

## Decision
**Option A.** (Fahad Naseer, 2026-12-27) It is made with the Deploy screen as soon as that screen passes review, before the other screens are finished. Fahad confirms each public deployment at the time.

Up: [[Open Questions for Fahad]] · Related: [[Specs/T5.4 - Deploy Screen Spec|Deploy screen spec]], [[Decisions Log]]
