---
type: decision
id: M3-Q22
module: M3
status: decided
raised_by: researcher
raised_on: 2026-10-27
blocks: [T6.2, T7.4]
recommendation: "A — Hassan or Fawaz, whoever has not touched T6, from the written docs only, on devnet, once T6.1a is green"
decision: "Version 1: C — Fahad follows the docs himself, reported as a self-run, not as unaided. Version 2: A — Hassan or Fawaz runs it unaided"
decided_by: Fahad
decided_on: 2026-12-25
adr: none
tags: [rwa-vault, decision, m3, task6]
updated: 2026-12-25
---
# Q22 — Who runs the "unaided" onboarding rehearsal (T6.2), and when?

**Why it matters (plain words):** M3 is done only when "a provider onboards a gold lot **unaided**". The T6 spec §5 says
the tester must be a non-author working from the docs alone, with every question they ask logged as a documentation
defect. No one is named, so the rehearsal can quietly become the author running their own script.

**Blocks:** T6.2, T7.4 (MS1 dry-run)

## Options
- **Option A — A teammate who did not build T6** (Hassan or Fawaz), on devnet, after T6.1a is green.
- **Option B — An outside tester** (a classmate or supervisor) — strongest evidence, hardest to schedule.
- **Option C — You run it yourself** — weakest; you know the answers.

## Recommendation
**Option A**, with Option B as the final MS1 rehearsal if time allows.

## Decision
> **Option A (Fahad, 2026-10-28).** A teammate who did not build T6 — Hassan or Fawaz, whoever has not touched T6 —
> runs the rehearsal on devnet from the docs alone, after T6.1a is green. If time allows, an outside tester (Option B) repeats
> it as the final MS1 dry run. The specific person is named when the protocol is handed over.
>
> **Participant: decided later (Fahad, 2026-10-28, decision card).** Named on the day of the run, from whoever of
> Hassan or Fawaz has authored none of T6.0, T6.1a or T6.1b (check with T6.2 §6a's `git log` line).

> **Changed 2026-12-25 (Fahad).** No dependency on Hassan or Fawaz in version 1. Fahad follows How to Run himself and records it as a
> **self-run**. It does not prove "unaided", so T6.2 stays unticked until the version 2 run by Hassan or Fawaz.

Up: [[Open Questions for Fahad]] · Related: [[Specs/T6 - Provider Onboarding Console|T6 spec §5]]
