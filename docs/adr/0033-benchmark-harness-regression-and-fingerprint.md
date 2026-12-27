# ADR 0033 — Benchmark harness, regression check and machine fingerprint

- **Status:** Reserved
- **Date:** 2026-12-27
- **Deciders:** Fahad Naseer
- **Answers:** M1-Q09, M1-Q11 and M1-Q13 (decided 2026-12-27, option A for each)
- **Supersedes:** in ADR 0010 only, the choice of `criterion`, the way the 25% regression check on D1 is made, and the
  undefined fingerprint fields. The rest of ADR 0010 stands unchanged.

## Status note

The decision is made and binding. The number is claimed only once this file is **committed**, and the record becomes
`Accepted` when Fahad accepts this text.

## Context

ADR 0010 is Accepted, so ADR 0001 forbids editing it. Three of its points cannot be built as written:

- It fixes warm-up and measured **iteration counts**. Criterion warms up by time and normally averages many iterations
  into one sample, so its p95 is not a p95 over single operations.
- It compares D1 runs of different commits. GitHub does not guarantee the same CPU for each run, so a CPU change can
  look like a slowdown or hide one.
- It names a "RAM bucket" without defining it, and a browser cannot read the CPU model.

## Decision

**Native harness.** Use our own harness (`harness = false`). It times each operation once and keeps every raw value.

**Regression check.** One CI job builds the base commit and the new commit, measures both on the same machine,
alternating, and compares the medians. More than 25% slower fails.

**Fingerprint.** The RAM bucket is installed RAM rounded to the nearest of 4, 8, 16, 32, 64 or 128 GB. A1 uses the
device model, core count, `deviceMemory` and Android major version. D2 browser runs use the native scan of the same
machine.

## Consequences

- **Good.** The reported p95 describes single operations, and both sides of a regression check share one machine.
- **Costly.** We maintain the timing code, and the regression job takes about twice as long.
- **Costly.** An Android major update makes A1 look like a new machine.

## Alternatives considered

- **Keep criterion and reword the protocol.** Rejected: the p95 would be a p95 of averages.
- **Compare with a stored D1 result.** Rejected: it gives false alarms and can hide a real slowdown.
- **Leave the Android version out.** Rejected: a major update can change speed without being flagged.
