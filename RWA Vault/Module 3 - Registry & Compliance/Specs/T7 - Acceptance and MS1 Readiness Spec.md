---
type: spec
task: T7
module: M3
status: ready to code
researcher: Claude (Researcher role)
depends_on: ["T5.2", "T5.3", "T6.1b", "T6.2"]
tags: [rwa-vault, m3, t7, spec]
updated: 2026-12-23
---
# 🧭 T7 — Is Module 3 ready to be examined?

**In plain words.** T7 is the inspection before the examiner arrives. The examiner will take a fresh copy of the
project on their own computer, press build, and ask "show me". Everything below is about that moment: does it build for
a stranger, do the tests test what we say they test, and can one bar go from paper to token while someone watches?

## 1. Result of the inspection on 2026-12-23 (commit `8ce4f4c`)

| Check | Result |
|---|---|
| `forge test` in the working folder | ✅ 285 passed, 0 failed |
| `forge build` from a **clean clone** | ❌ **fails**: `Source "lib/onchain-id/contracts/ClaimIssuer.sol" not found` |
| Onboarding command on **Windows** | ❌ **does nothing and reports success** (exit 0) |
| Reserve-source conformance suite | ❌ never runs; when run, **C8 fails** |
| CI on Module 3 code | ❌ has never run |
| End-to-end onboarding with B1 and B2 repaired in a scratch copy | ✅ LIVE, 5 transactions; re-run mints nothing |

The working folder builds only because this machine still has an untracked `contracts/lib/onchain-id`. Hassan, Fawaz and
the examiner do not.

## 2. Blockers, in the order to fix them

**B1. Clean clone does not build.** `contracts/src/identity/vendor/OnchainId.sol:8-9` imports
`@onchain-id/solidity/...`, a submodule that was removed when ADR `0031` vendored the code by copy. Nothing imports that
file. *Fix:* delete it, the `contracts/lib/onchain-id` entry in `.gitmodules`, and line 3 of `contracts/remappings.txt`.
*Proof:* in the clone, deleting the file alone gave a clean build and 285 of 285.

**B2. Commands are silent on Windows.** `scripts/onboard/run.mjs:139` and `make-fixture-attestation.mjs:107` start only if
`` import.meta.url === `file://${process.argv[1]}` ``, which is never true for a Windows path. *Fix:*
`if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)`. *Proof:* both commands then worked in
the clone. Six onboarding tests also need portable helpers (they rely on a shebang script and `/` paths); after the guard
fix the suite is 9 pass, 6 fail on Windows.

**B3. D3 is not implemented.** [[Specs/T5.2 - Role Assignment and Multisig Spec|T5.2]].

**B4. The reserve source misses two rules of its own spec.**
[[Specs/T0.7 - Reserve Attestation Source|T0.7]] §4.1 and clause C8 require refusing a repeated envelope hash and a future
valuation. `CustodianAttestationSource.sol:83-94` does neither, and no concrete test subclasses the conformance suite, so
nobody saw it. **Ruling:** T0.7 wins over the later T4.3 note "no freshness judgement". Refusing a date that has not
happened is a check on whether the record is well formed, not on whether it is fresh; the 24-hour window stays in the
registry. The registry already refuses both a future date and a stale sequence, so **no bad admission was possible**; what
was at risk is the record that people read. Add:
- `error EnvelopeAlreadySubmitted(bytes32 envelopeHash);`, checked across all assets
- `error ValuationInFuture(uint64 valuationTs, uint64 blockTime);`
- `contracts/test/registry/CustodianAttestationSourceConformance.t.sol`, a concrete subclass of the suite

The as-built names `SequenceNotIncreasing` and `MissingEnvelopeHash` **stand**; T0.7's names for the same errors are
superseded. This is cheap only now: once deployed, the contract is immutable.

**B5. CI does not watch this branch.** `.github/workflows/ci.yml:28,30` runs only for `main`. The last run was 2026-08-17.
*Fix:* run on every pull request, and on pushes to `main` and `feat/finance-modules`. Expect the first run to be red: the
`node` job has known M1 problems ([[Threads/Thread - T6.1b Console Page]], 2026-10-28).

## 3. T7.1 — Full suite and invariants at ≥ 10,000 runs

**Finding.** No profile gives 10,000 invariant runs. The default is 256 runs × 500 calls, and CI sets the same
(`foundry.toml:91-93`). The "1,000,000" at `:85` is **fuzz** runs, which do not apply to invariants.

**Ruling on what the number means:** 10,000 *runs*, as written, at depth 50. Keep the existing 256 × 500 as well, because
long sequences find different bugs from many short ones.

```toml
[profile.ms1.invariant]
runs = 10000
depth = 50
```

*Cost:* measured 50,000 calls in 71 s for one invariant, so 500,000 calls is **about 12 minutes per invariant (estimate)**.
There are four. 10,000 × 500 would be about 2 hours each, and is not worth it. Run it before a gate, not on every push.

**The suite could pass while testing nothing.** The handler counts mints in `ghostSuccessfulMints`
(`AttestedSupplyLeReserve.t.sol:29,63`) and **no test reads it**. If a change made every mint fail, "no mint exceeds the
reserve" would still be green. *Fix:* a deterministic test that drives the handler to a successful mint, a refused mint
after a freeze, and a refused mint after a downward attestation. Do not assert "at least one mint" inside each random run:
a short run can legitimately have none, so it would fail at random.

Also: CI's invariant job matches only `test/invariant/**`, so `test/registry/ClaimTopicsRegistryInvariant.t.sol` never gets
the CI profile. Move the file or widen the match.

- **AC-T7.1-1** From a clean clone: `forge build`, `forge fmt --check`, `forge test` all pass.
- **AC-T7.1-2** `FOUNDRY_PROFILE=ms1` passes for all four invariants; the saved output shows `runs: 10000`.
- **AC-T7.1-3** The non-vacuity test fails when the handler's mint is stubbed out (show the mutant).
- **AC-T7.1-4** The conformance subclass runs 11 tests, 11 pass, **C8 included**.
- **AC-T7.1-5** CI runs on a pull request into `feat/finance-modules`, and its contracts jobs are green.
- **AC-T7.1-6** `pnpm test:onboard` and `pnpm abis:check` run in CI. Neither does today. The first needs the Rust addon, so
  it goes in a job that builds it.
- **AC-T7.1-7** The Foundry version is pinned in CI (today `version: stable`; this machine has 1.7.1).

## 4. T7.2 — Gas snapshot

**Finding.** No snapshot exists. A bare `forge snapshot` would measure whole tests, set-up included, which is not the cost
of a mint.

**Plan.** One file `contracts/test/gas/M3Gas.t.sol`, using the real wiring and the `vm.snapshotGasLastCall` cheatcode, run
with `--isolate` so each call is priced as its own transaction. Commit the JSON it writes and have CI check it with
`FORGE_SNAPSHOT_CHECK=true`.

**Baseline (2026-12-23; isolated, one KYC topic, optimizer 200, cancun):**

| Path | Gas |
|---|---|
| Mint, new holder | 185,987 |
| Mint, existing holder | 168,887 |
| Transfer, existing holder | 155,119 |
| Admit, first | 116,823 |
| Admit, re-attestation | 64,183 |
| Register | 94,676 |
| Submit attestation, first | 117,215 |
| Freeze | 32,263 |

B4 adds a storage write to each submission, so expect that row to rise. These are execution costs on a local EVM. A rollup
also charges for posting data, so **do not quote them as testnet fees**.

- **AC-T7.2-1** The committed snapshot covers all eight rows and names the compiler settings.
- **AC-T7.2-2** CI fails when a row changes without the file being updated (show it once).

## 5. T7.3 — ADRs

| Item | State | Needed |
|---|---|---|
| `0028`, `0029`, `0030`, `0031` | files exist, `Status: Reserved`, no full record | write each from its Question note; Fahad accepts |
| D3 (submitter ≠ agent) | in [[Decisions Log]] only | an ADR; claim the next number by committing the file |
| `0031` | missing from `docs/adr/README.md` (added to [[ADR Index]] 2026-12-23) | README row; "next number" there becomes `0032` |
| `0027` | names `pqctl` as a verifier | `pqctl` handles SLH-DSA only and cannot check this signature; pq-core does. The ADR is accepted and immutable, so record the correction in the D3 or `0031` pass, not by editing it |

- **AC-T7.3-1** No ADR that MS1 relies on is `Reserved`.
- **AC-T7.3-2** Every file in `docs/adr/` is in both indexes and the reverse, checked by a command in the thread.
- **AC-T7.3-3** Each acceptance is Fahad's, dated.

## 6. T7.4 — The MS1 dry run

**Sentence to prove:** *a physical gold lot is registered and tokenised against an attested reserve, in fine grams.*

| # | Show | Pass when |
|---|---|---|
| 1 | Clean clone, build, test | version 1: green in a fresh clone and in CI; version 2: also on a machine that is not the author's |
| 2 | Deploy with the multisig (T5.3 run B) | one signature refused, two accepted |
| 3 | Custodian signs the lot's envelope (T8) | file verifies; the key never touches the operator's folder |
| 4 | Submitter posts it; agent tries with a **stale** one first | plain-language refusal, nothing sent |
| 5 | Agent admits and mints | LIVE, supply 999.9 g, supply ≤ reserve |
| 6 | Direct transfer to an unverified wallet | `ReceiverNotVerified` |
| 7 | Mint one unit above the reserve | refused |
| 8 | Freeze, then a holder transfers | mint refused, **transfer works** (ADR `0019` §6) |

**Say these out loud. They are the honest limits:**
1. The custodian and the KYC issuer are **simulated by the project**.
2. The post-quantum signature is checked **off-chain**; on-chain, clause 1 trusts the submitter (ADR `0027`). The
   separate agent re-checks the record.
3. Supply can exceed reserve if the custodian later attests less. New minting then stops (ADR `0019` §3).
4. The envelope is an interim format until Module 2 delivers its own.
5. Version 1: one person holds all three owner keys, and the onboarding was a self-run, not an unaided one (Q31, Q22).

- **AC-T7.4-1** All eight steps recorded in `docs/reports/M3-ms1-dry-run.md` with commit, network and outputs.
- **AC-T7.4-2** Version 1: the self-run is recorded, with no open P0. Version 2: T6.2 has passed.
- **AC-T7.4-3** The five limits are in the report and the spoken script.

**Real-world comparison for the viva:** Paxos publishes its gold token's reserve reports
[monthly, examined by an outside accounting firm](https://www.paxos.com/paxg-transparency). QORA's τ is 24 hours, which is
fresher, but nobody independent examines it. Claim the first and admit the second.

## 7. Order of work
B1 → B2 → B5 → B4 → T5.2 (B3) → T8.2/T8.3 → T5.3 → T7.1, T7.2 → T6.2 → T7.3 → T7.4.
B1 and B2 are a few lines each and block the rehearsal outright.

Up: [[Tasks/T7 - Acceptance & MS1 Readiness]] · Related: [[Threads/Thread - T7 Acceptance & MS1 Readiness]], [[Specs/T6.2 - Unaided Rehearsal Protocol]]
