---
type: decision
id: M1-Q04
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — accept a context in test-only code"
decision: "A — accept a context in test-only code; production keeps an empty context"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: none
tags: [rwa-vault, decision, m1, t4]
updated: 2026-12-25
---
# Q04 — Should the ACVP signature tests run cases that carry a context string?

**Why it matters (plain words):** NIST's signature test cases carry an extra input called a context string, but our production code always leaves it empty. If we run only the empty-context cases, we may test almost nothing and still see a green result.

**Blocks:** S4-02, S4-04 (signing and verification cases) · **Does not block:** S4-01, S4-03, S4-05

## Options
- **Option A — accept a context in test-only code.** Add a context argument to the `kat`-only signing hook and a `kat`-only verify hook. Production stays fixed to an empty context (ADR 0006). *Cost:* small, in `native/src/kat.rs`. *Risk:* the hooks must stay out of release builds; the existing symbol scan checks this.
- **Option B — run empty-context cases only.** No code change. *Cost:* none. *Risk:* few or zero cases, so the conformance claim is weak or the zero-case guard fails.

## Recommendation
**Option A** (accept a context in test-only code), because it runs the published cases without changing what production signs.

**ADR or criteria affected:** none expected; ADR 0006 is unchanged.

## Decision
> **A, decided by Fahad Naseer on 2026-12-25.** The ACVP signature tests run every published case, with its context, through `kat`-only hooks. Production signing and verification keep an empty context (ADR 0006), and domain separation stays in the envelope fields.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T4 - Conformance]], [[Specs/T4 - Conformance Build Spec]] (R1)
