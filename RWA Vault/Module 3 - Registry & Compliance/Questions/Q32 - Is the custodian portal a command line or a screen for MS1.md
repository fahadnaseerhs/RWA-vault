---
type: decision
id: M3-Q32
module: M3
status: decided
raised_by: researcher
raised_on: 2026-12-23
blocks: [M3-T8.3]
recommendation: "A — command line for MS1, a screen later over the same code"
decision: "Screens, not a command line, for every person, from MS1 on (changed 2026-12-26; was A, command line for MS1)"
decided_by: "Fahad Naseer"
decided_on: "2026-12-26"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-26
---
# Q32 — For MS1, is the custodian's portal a command line or a screen?

**Why it matters (plain words):** C1 said the simulated custodian works "behind a portal". A web page looks better, but the
private key would then live in a browser. A command line keeps the key in a file on the custodian's own machine and is much
less work.

**Blocks:** T8.3 only · **Does not block:** T8.1, T8.2, T8.4, T8.5

## Options
- **Option A — Command line now, screen later over the same code.** · *Cost:* smallest · *Risk:* less impressive to watch.
- **Option B — A separate page in `apps/ops-console`.** · *Cost:* larger; key handling in the browser · *Risk:* the
  custodian's desk sits inside the operator's app, which blurs the separation T8 exists to show.
- **Option C — A separate small web app.** · *Cost:* largest · *Risk:* a third front end to maintain before MS1.

## Recommendation
**Option A**, because T8's claim is that the custodian's key is separate from the platform, and a separate program on a
separate machine shows that better than another tab.

## Decision
**Changed: screens, no command line.** Each job goes on the screen of the person who does it, and each module builds its own screens when it is completed.
(Fahad Naseer, 2026-12-26) How: [[Specs/T6.4 - Screens Plan|Screens plan]]. The custodian gets a separate app, with the key kept outside the browser (closest to option C).

### Earlier decision, replaced
**Option A.** Command line for MS1. (Fahad Naseer, 2026-12-25)

**Condition, for later:** before any custodian screen is designed, research which custodians Fasset and comparable companies
use and what those custodians actually do. The screens are then built to match. *(Still stands; the research, T8.6, is now needed before the MS1 custodian screen.)*

Up: [[Open Questions for Fahad]] · Related: [[Decisions Log]], [[Specs/T8 - Custodian Attestation Portal Spec]]
