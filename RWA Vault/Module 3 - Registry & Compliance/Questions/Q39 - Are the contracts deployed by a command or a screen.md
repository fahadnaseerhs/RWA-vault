---
type: decision
id: M3-Q39
module: M3
status: decided
raised_by: researcher
raised_on: 2026-12-27
blocks: [M3-T5.4]
recommendation: "A"
decision: "B — a Deploy screen; rehearsal and deployment both through screens"
decided_by: "Fahad Naseer"
decided_on: "2026-12-27"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-27
---
# Q39 — Are the contracts deployed by a command or a screen?

**Why it matters (plain words):** Putting the contracts on the network happens rarely, but it is the moment the project becomes public. A tested script exists; a screen does not.

## Options
- **Option A — One prepared command, run once.** · *Cost:* none · *Risk:* breaks the no-command-line rule.
- **Option B — A Deploy screen, confirmed in MetaMask.** · *Cost:* a new screen and its tests · *Risk:* a second way to deploy that must match the script.

## Decision
**Option B.** The rehearsal and the deployment are both done through screens; this is part of what we are building, not extra. (Fahad Naseer, 2026-12-27) It replaces the exception in the Screens plan §3.

Up: [[Open Questions for Fahad]] · Related: [[Specs/T5.4 - Deploy Screen Spec|Deploy screen spec]], [[Decisions Log]]
