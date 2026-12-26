---
type: decision
id: M3-Q33
module: M3
status: decided
raised_by: debugger
raised_on: 2026-12-25
blocks: [M3-T8.2]
recommendation: "A — dry run unless `--broadcast` is given"
decision: "A — Preview by default; send only with --broadcast"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-25
---
# Q33 — Should `m3:attest` be a dry run unless `--broadcast` is typed?

**Why it matters (plain words):** Today `m3:attest submit` and `m3:attest admit` send a real transaction by default, but `m3:onboard` sends only
with `--broadcast`. Someone used to one command can send by accident with the other, and on a public network that cannot be undone.

**Blocks:** final behaviour of T8.2 · **Does not block:** DBG-03 (unknown flags are refused whichever option is chosen)

## Options
- **Option A — Dry run by default; send only with `--broadcast`.** Same rule as `m3:onboard`. · *Cost:* a small change to `attest.mjs`,
  its tests, the T8 spec and [[How to Run Module 3]] · *Risk:* someone forgets the flag and thinks they sent; the output must say "dry run, nothing sent".
- **Option B — Keep sending by default.** `--dry-run` stays the way to practise. · *Cost:* none · *Risk:* two commands with opposite
  defaults; a forgotten flag sends.

## Recommendation
**Option A**, because forgetting a flag should cost a repeat of the command, not a public transaction.

## Decision
**Option A.** (Fahad Naseer, 2026-12-25) Specified in AC-T8-11 in the [[Specs/T8 - Custodian Attestation Portal Spec|T8 spec]].

Up: [[Open Questions for Fahad]] · Related: [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report]] §4, ASK-1, [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]]
