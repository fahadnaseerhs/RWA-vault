---
type: decision
id: M3-Q40
module: M3
status: decided
raised_by: researcher
raised_on: 2026-12-27
blocks: [M3-T5.3]
recommendation: "A"
decision: "One public copy, kept and improved (changed 2026-12-27; was A, an early test copy)"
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

**Changed by Fahad, 2026-12-27:** no separate trial copy and no `SIM-TRIAL-` name. One copy is deployed on Arbitrum Sepolia and kept. Screens, owner settings, investors, slips and the token name can change afterwards. Contract code cannot (ADR `0025`): a fault there needs a new deployment with a new lot name. The practice rehearsal on 31337 and Fahad's yes at the time still come first.

Up: [[Open Questions for Fahad]] · Related: [[Specs/T5.4 - Deploy Screen Spec|Deploy screen spec]], [[Decisions Log]]
