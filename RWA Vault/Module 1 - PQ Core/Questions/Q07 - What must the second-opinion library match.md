---
type: decision
id: M1-Q07
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — compare what is repeatable"
decision: "A — compare only what is repeatable, with the library unmodified"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: "0032"
tags: [rwa-vault, decision, m1, t4]
updated: 2026-12-25
---
# Q07 — What must the second-opinion library (`pqcrypto-*`) match?

**Why it matters (plain words):** The plan asks for byte-identical output on every case. That library picks its own random numbers and does not accept a seed, so its new keys and signatures can never equal ours. It also has no SLH-DSA.

**Blocks:** S4-09 · **Does not block:** all other T4 subtasks

## Options
- **Option A — compare what is repeatable.** Compare the verify result for signatures and the shared secret for decapsulation, on five primitives. Report SLH-DSA as having no second opinion. *Cost:* small. *Risk:* key generation and signing bytes are covered by NIST vectors only.
- **Option B — patch the library to accept a seed.** Full byte comparison. *Cost:* medium, and we maintain a fork. *Risk:* a modified library is a weaker independent witness.

## Recommendation
**Option A** (compare what is repeatable), because an unmodified library is the more independent witness.

**ADR or criteria affected:** ADR 0032 amends ADR 0009 Source D and rewords AC-S4-09.

## Decision
> **A, decided by Fahad Naseer on 2026-12-25.** Source D compares the verify result for signatures and the shared secret for decapsulation, on the five PQClean primitives. The library is not patched. SLH-DSA is reported as having no second opinion.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T4 - Conformance]], [[Specs/T4 - Conformance Build Spec]] (R4)
