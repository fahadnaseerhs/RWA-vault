---
type: decision
id: M1-Q05
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — two test-only functions"
decision: "A — two test-only functions that take fixed randomness"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: none
tags: [rwa-vault, decision, m1, t4]
updated: 2026-12-25
---
# Q05 — How do we feed Falcon fixed randomness so its official answers can be reproduced?

**Why it matters (plain words):** Falcon's official answers were produced from known random bytes. Our library has no way to accept those bytes for Falcon, so today we cannot check its key generation or signing against the official file.

**Blocks:** S4-06, and the Falcon part of S4-10 · **Does not block:** S4-05, S4-07 unit tests

## Options
- **Option A — two test-only functions.** `falcon_keygen_from_entropy` and `falcon_sign_from_entropy`, compiled only with `kat`. The random generator stays in the test tree, as ADR 0007 requires. *Cost:* small. *Risk:* two more names the release scan must forbid.
- **Option B — verify only.** Check that official Falcon signatures verify, and skip key generation and signing. *Cost:* none. *Risk:* weaker evidence for the one primitive that already has the weakest grade.

## Recommendation
**Option A** (two test-only functions), because it tests all three Falcon operations against the official file.

**ADR or criteria affected:** none expected; ADR 0007 already allows seed-taking `kat` functions.

## Decision
> **A, decided by Fahad Naseer on 2026-12-25.** `falcon_keygen_from_entropy` and `falcon_sign_from_entropy` exist only with the `kat` feature. The random generator stays in the test tree (ADR 0007). The symbol scan must forbid both names in every release build.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T4 - Conformance]], [[Specs/T4 - Conformance Build Spec]] (R2)
