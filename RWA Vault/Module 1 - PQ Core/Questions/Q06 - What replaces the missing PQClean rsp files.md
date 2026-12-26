---
type: decision
id: M1-Q06
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — compare hashes"
decision: "A — compare hashes with PQClean's published nistkat-sha256"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: "0032"
tags: [rwa-vault, decision, m1, t4]
updated: 2026-12-25
---
# Q06 — What replaces the PQClean `.rsp` files, which we do not have?

**Why it matters (plain words):** The plan says to run answer files shipped with PQClean. There are none in our vendored copy, and the `pqcrypto-*` packages carry only SHA-256 hashes of the expected output. The criterion AC-S4-08 cannot pass as written.

**Blocks:** S4-08 · **Does not block:** all other T4 subtasks

## Options
- **Option A — compare hashes.** Regenerate PQClean's NIST-KAT output with our build and compare its SHA-256 with the published `nistkat-sha256`. *Cost:* medium. *Risk:* a mismatch says that something differs, not where.
- **Option B — drop Source C.** Rely on NIST vectors and the second-opinion library. *Cost:* none. *Risk:* loses one independent check of our C build.

## Recommendation
**Option A** (compare hashes), because it keeps the build-correctness check that ADR 0009 wanted, using what PQClean really publishes.

**ADR or criteria affected:** ADR 0032 amends ADR 0009 Source C and rewords AC-S4-08.

## Decision
> **A, decided by Fahad Naseer on 2026-12-25.** Source C becomes a hash comparison: regenerate PQClean's NIST-KAT output with our build and compare its SHA-256 with `nistkat-sha256` at the vendored commit. It stays build-correctness evidence, not standards conformance.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T4 - Conformance]], [[Specs/T4 - Conformance Build Spec]] (R3)
