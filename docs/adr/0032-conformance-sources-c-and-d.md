# ADR 0032 — Conformance Sources C and D: hash comparison and repeatable results only

- **Status:** Reserved
- **Date:** 2026-12-25
- **Deciders:** Fahad Naseer
- **Answers:** M1-Q06 and M1-Q07 (decided 2026-12-25, option A for both)
- **Supersedes:** the wording of **Source C** and **Source D** in ADR 0009 only. The rest of ADR 0009, including its
  evidence-grade table, stands unchanged.

## Status note

The decision is made and binding. The number is claimed only once this file is **committed**, and the record becomes
`Accepted` when Fahad accepts this text.

## Context

ADR 0009 is Accepted, so ADR 0001 forbids editing it. Two of its sources cannot be built as written:

- **Source C** names `.rsp` fixtures shipped with PQClean. The vendored copy has none. PQClean publishes a SHA-256 of
  the expected output instead, as `nistkat-sha256` in each scheme's `META.yml`.
- **Source D** asks for byte-identical output from the `pqcrypto-*` crates on every case. Those crates draw their own
  randomness and accept no seed, so their keys, signatures and ciphertexts can never equal ours. They also have no
  SLH-DSA.

## Decision

**Source C — upstream KAT hashes.** Regenerate PQClean's NIST-KAT output with our build, for the five PQClean
primitives, and compare its SHA-256 with `nistkat-sha256` at the vendored commit. This remains a build-correctness
check, not a standards check, and is reported as such.

**Source D — differential oracle.** Use the `pqcrypto-*` crates unmodified, on the same five primitives. Compare only
results that have one right answer: the verify result for signatures and the shared secret for decapsulation. The cases
come from Sources A, B and C. The report states that SLH-DSA has no differential oracle.

Any mismatch in either source fails the run.

## Consequences

- **Good.** Both checks can now pass or fail for a real reason, and the second opinion stays independent.
- **Costly.** A Source C mismatch says that something differs, not where.
- **Costly.** Source D gives no evidence for key generation, signing or encapsulation bytes. Those rest on Sources A,
  B and C.
- **Costly.** SLH-DSA rests on ACVP alone for correctness, because neither Source C nor Source D covers it.

## Alternatives considered

- **Drop Source C.** Rejected: it loses an independent check of our C build.
- **Patch `pqcrypto-*` to accept a seed.** Rejected: we would maintain a fork, and a modified library is a weaker witness.
