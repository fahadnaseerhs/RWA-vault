---
type: decision
id: M1-Q13
module: M1
status: decided
raised_by: researcher
raised_on: 2026-12-25
blocks: []
recommendation: "A — the definition in the spec"
decision: "A — the fingerprint definition in the T5 spec"
decided_by: "Fahad Naseer"
decided_on: "2026-12-27"
adr: "0033"
tags: [rwa-vault, decision, m1, t5]
updated: 2026-12-27
---
# Q13 — Which fields and RAM sizes identify a benchmark machine?

**Why it matters (plain words):** The fingerprint tells us whether later results came from the same machine. ADR 0010 uses a RAM bucket without defining it, and includes the CPU model, which a browser cannot see.

**Blocks:** S5-06, S5-07, S5-08 · **Does not block:** S5-01 to S5-05

## Options
- **Option A — the definition in the spec.** RAM rounded to the nearest of 4, 8, 16, 32, 64 or 128 GB. The phone uses model, core count, `deviceMemory` and Android major version. Desktop browser runs reuse the native scan. *Cost:* small. *Risk:* an Android major update makes the phone look like a new machine.
- **Option B — the same, without the Android version.** *Cost:* small. *Risk:* a major update can change speed without being flagged.

## Recommendation
**Option A** (the definition in the spec), because ADR 0010 already lists the OS major version, and a major update can change the results.

**ADR or criteria affected:** clarifies ADR 0010.

## Decision
> **A, decided by Fahad Naseer on 2026-12-27.** RAM is rounded to the nearest of 4, 8, 16, 32, 64 or 128 GB. A1 uses device model, core count, `deviceMemory` and Android major version. D2 browser runs reuse the native scan.

Up: [[Decisions/Open Questions for Fahad]] · Related: [[Tasks/T5 - Benchmarks]], [[Specs/T5 - Benchmarks Build Spec]] (B5)
