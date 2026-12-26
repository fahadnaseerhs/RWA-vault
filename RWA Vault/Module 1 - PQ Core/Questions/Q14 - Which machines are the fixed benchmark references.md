---
type: decision
id: M1-Q14
module: M1
status: open
raised_by: researcher
raised_on: 2026-12-25
blocks: [M1-T5]
recommendation: "D2: Fahad's current workstation, if it stays available to the end. A1: no recommendation, because the phones the team owns are not known"
decision: ""
decided_by: ""
decided_on: ""
adr: none
tags: [rwa-vault, decision, m1, t5]
updated: 2026-12-25
---
# Q14 — Which workstation is D2 and which Android phone is A1?

**Why it matters (plain words):** These two machines are fixed for the whole project. Replacing one later makes all of its earlier results impossible to compare, and needs a new ADR.

**Blocks:** the first real D2 and A1 runs, closing T5 · **Does not block:** all T5 code, which can be built and tested with fixtures

## Options
- **D2 — workstation.** Any team machine that will stay available until the end of the project.
- **A1 — phone.** A physical Android released in the last four years, Snapdragon 6-series or Dimensity 700-series class, 4–8 GB RAM, with Chrome. No emulator and no flagship.

## Recommendation
D2: Fahad's current workstation, if it stays available to the end. A1: no recommendation, because the phones the team owns are not known.

**ADR or criteria affected:** registration on first run (ADR 0010); no new ADR.

## Decision
> _Empty until Fahad decides._

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T5 - Benchmarks]], [[Specs/T5 - Benchmarks Build Spec]] (§2)
