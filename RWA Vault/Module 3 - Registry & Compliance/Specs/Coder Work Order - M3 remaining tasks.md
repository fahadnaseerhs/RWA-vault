---
type: spec
tags: [rwa-vault, m3, work-order]
tasks: [T3, T5, T6, T7, T8]
status: active work order
from: Researcher
to: Coder
updated: 2026-12-27
---
# ⌨️ Coder Work Order — all remaining Module 3 code, except the demo

**In plain words.** The one page the ⌨️ Coder works from. It gathers what the Debugger found, what Fahad ruled on 2026-12-25, and the new slip book
work. Do the batches in order. The linked notes hold the detail and win if this page disagrees.

**Checked on disk 2026-12-25, 15:10 PKT, before the work:** every task below was still open; the M3 tools and contracts were last changed at 13:11.

| Batch | What | Tasks | May start |
|---|---|---|---|
| **1** | Finish the Debugger's defects | 1–3 | ✅ closed 2026-12-26 |
| **2** | Build Fahad's rulings | 4–7 | ✅ closed 2026-12-26 |
| **3** | Make today's slip book safe | 8 | ✅ closed 2026-12-26 |
| **4** | Add the missing tests | 9–15 | ✅ closed 2026-12-26 |
| 🐞 | Debugger re-check: passed, [[Threads/Rounds/T7 - Debugger Report (M3 gate)\|report §8]] | | done 2026-12-26 |
| **5** | Slip book protocol, stages 2–5 | 16–19 | **deferred** until after the demo and after February 2027 ([[Questions/Q38 - When do we build the slip book protocol\|Q38]]) |

## Batch 1 — Debugger defects still open
Source: [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report]] §7. The other 12 of DBG-01 to DBG-13 are fixed.

**1. DBG-04, last case (high).** `scripts/onboard/run.mjs`
- Problem: a transaction that was sent but not yet mined is reported as "Nothing was sent", because only `receipts` is read.
- Do: treat every entry in forge's `transactions[]` that has a hash as sent. List those without a receipt as "sent, not confirmed".
- Done when: a fake forge that writes one hash and `receipts: []` no longer produces "Nothing was sent". A dry run still says it.

**2. DBG-14 (low).** `contracts/script/DeployM3.s.sol:413`
- Problem: `block.number` on Arbitrum is the Ethereum block, so `book --rebuild` searches from far too early.
- Do: record the network's own block number. Suggestion, not tested: `vm.rpc("eth_blockNumber", "[]")`, with `block.number` when there is no RPC.
- Done when: on a fork of Arbitrum Sepolia, `deployBlock` is close to `eth_blockNumber`; the deploy tests still pass without an RPC.

**3. DBG-15 (low).** `scripts/custodian/attest.mjs`, `cli.mjs`
- Problem: with the RPC down, a raw `TypeError: fetch failed` stack trace is printed.
- Do: one named error, `RpcUnreachable`, exit 5, naming the URL without any key in it.
- Done when: every command that uses the chain prints it, tested with a closed port.

## Batch 2 — Fahad's rulings

**4. Preview by default** ([[Questions/Q33 - Does m3-attest send only with --broadcast|Q33]], AC-T8-11). `scripts/custodian/attest.mjs:292`, `:482`
- Do: `submit` and `admit` run every check, print what would be sent, say nothing was sent, and stop. They send only with `--broadcast`.
  `--dry-run` may stay as the same as the default; `--dry-run` together with `--broadcast` is refused.
- Also: update the two examples in [[Running/How to Run Module 3]] (lines 169–170) and every printed command.
- Done when: without the flag the chain is unchanged; with it, both send.

**5. No recovery into the same wallet** ([[Questions/Q34 - May a wallet be recovered to itself|Q34]]). `contracts/src/tokens/Token.sol`
- Do: `error RecoverySameWallet(address wallet)`, the first check in `recoveryAddress` after `onlyOwner`. Then `pnpm abis:gen` and refresh the gas snapshot.
- Done when: `recoveryAddress(alice, alice, id)` reverts by name and Alice is still registered.
- **Must land before any public deployment:** contracts cannot be changed afterwards (ADR `0025`).

**6. Alarm for a cancelled slip on chain** ([[Questions/Q35 - What happens when a voided slip is posted anyway|Q35]], AC-T8-12). `scripts/custodian/book.mjs`, `cli.mjs`
- Do: new status `VOID_SLIP_ON_CHAIN`, `canSign: false`, checked before the `B`/`C` rows and against the latest `seq` of **both** the source and the registry.
  Show the number and both reserves. A new command appends an acknowledgement line with a required reason; it never edits a line.
- Done when: sign → void → submit → `book` and `sign` both stop with a non-zero exit and write nothing; after the acknowledgement, the next number signs.

**7. Say how to refresh a stale asset** ([[Threads/Thread - T6.1a Onboarding Command|Thread T6.1a]], 14:56). `contracts/script/OnboardAsset.s.sol:467`, `apps/ops-console/src/onboarding/logic.ts:190`
- Do: change **only the message**. It names the route: custodian signs the next slip → `m3:attest submit` → `m3:attest admit` → `m3:onboard` with the new slip. `m3:onboard` does not re-admit by itself.
- Done when: both places show the same sentence, from one shared constant where possible.

## Batch 3 — Today's slip book (finding F1)

**8. One number, one slip** ([[Specs/T8.5 - Slip Book Protocol Implementation|T8.5 spec]] §2, §9 stage 1). `scripts/custodian/book.mjs`, `cli.mjs`
- Problem: two overlapping `sign` commands get the same number, both lines are accepted, and the book then fails on every command.
- Do:
  - After the person types "yes", take a lock, re-read the book and the chain, reserve the number, and release the lock. **Never hold the lock while waiting for the person.**
  - If the number differs from the one on screen, show the summary again and ask again.
  - `reserved` is a new line written **before** signing, with a zero `envelopeHash`. The `signed` line for the same `seq` then fills it in, so the "strictly greater" rule at `book.mjs:260` must allow exactly this one case.
  - `appendBookEntry` itself refuses a used `seq`, inside the lock.
  - Force each line to disk (`fsync`) before continuing.
  - After a crash, a `reserved` number with no signature can only be voided. A lock left by a dead process is reported by name and taken over only if that process is gone.
- Done when: AC-SB-1 (20 overlapping signs give 20 different numbers and a readable book) and AC-SB-2 (a kill at each point never reuses a number). The DBG-01 tests still pass, and old books still read.

## Batch 4 — Missing tests
Source: report §3 and §7. Each test must **fail when the named line is removed**; say so in the handoff.

| # | Test for | Where | Must catch |
|---|---|---|---|
| **9** | DBG-05 guards | `DeployM3.t.sol` or a script test | a dry `run()` or `smoke()` rewriting the deployment file (`DeployM3.s.sol:97`, `:213`) |
| **10** | DBG-06 guard | `OnboardAsset.t.sol` or a script test | a dry run writing `owner-calls.json` (`OnboardAsset.s.sol:120`) |
| **11** | Compliance hooks | `Token.t.sol`, with a recording module | removing the `created`, `destroyed` or `transferred` call, each one; also check the arguments |
| **12** | Recovery into a wallet with frozen tokens | `Token.t.sol` | the frozen amount being overwritten instead of added |
| **13** | Deploy wiring | extend `test_WiringCheckCatchesMergedRoles` | submitter as agent of the asset registry or of the identity registry; a wrong `owner.token` |
| **14** | Mint after a changed admission | extend `test_OnboardRefusesToMintOnUnsignedAdmission` | removing the admitted `seq` or `valuationTs` comparison |
| **15** | Multisig batch, **without a fork** | new test for `OwnerBatch` | wrong signature order, operation byte, call type or zero-value guard. CI always skips the fork test today |

**Also in batch 4, same area:**
- **Invariant strength** (`AttestedSupplyLeReserve.t.sol`): pass the submitter in the handler's constructor instead of the fuzzed `setSubmitter`, and keep most mints within the remaining reserve. Report how many
  runs still set the downward-attestation flag; it was 220 of 257.
- **Optional, low:** a test for the claim issuer and topic comparison in `IdentityRegistry`.

## 🐞 Stop here
Hand off in the T7 thread with the full test output. The Debugger re-checks, then the 🧭 Researcher verifies.

## Batch 5 — Slip book protocol (DEFERRED until after February 2027, do not start)
Everything is in the [[Specs/T8.5 - Slip Book Protocol Implementation|T8.5 spec]]; the criteria are its §8.

| # | Stage | Build | Criteria |
|---|---|---|---|
| **16** | 2 | New record format, one book for all lots, Merkle tree, signed checkpoint, signed void and acknowledgement (§3) | AC-SB-6, 7 |
| **17** | 3 | `services/custodian-signer`: preparer and approver, key provider (§5.4, §6) | AC-SB-3, 4, 5 |
| **18** | 4 | `services/slip-witness`, `WitnessedAttestationSource.sol`; then the tools, onboarding and console read the proof (§4, §5.2, §5.3) | AC-SB-8 to 12, 16 |
| **19** | 5 | `FreezeGuard.sol`, `services/slip-monitor`, copies that cannot be overwritten (§5.2, §5.5) | AC-SB-12 to 14 |

The 🧭 Researcher writes the ADR amending `0027` before task 16 starts. Stage 6 and AC-SB-15 belong to M9, M10 and M11.

## Batch 6 — Screens (added 2026-12-26, after batches 1 to 4)
Fahad ruled that no person uses a command line ([[Questions/Q32 - Is the custodian portal a command line or a screen for MS1|Q32]]). Everything is in the [[Specs/T6.4 - Screens Plan|Screens plan]]; the criteria are its §4. Batches 1 to 4 are not wasted: their code runs behind the screens.

| # | Build | May start |
|---|---|---|
| **19b** | `packages/ui` from the [[Screen Design Guide]]; existing console restyled with it | ✅ closed 2026-12-27 |
| **20** | S6 public gold registry page, then **stop for Fahad's approval of the look** (AC-UI-6) | ✅ closed 2026-12-27; look approved by Fahad |
| **20b** | **First:** make `packages/pq-core/src/wasm.ts` load in a browser as well as in Node. Done when the console builds, and step 2 checks a real slip in a real browser without a stand-in; all `pq-core` tests still pass | ✅ closed 2026-12-27 |
| **20c** | **First now:** make GitHub's checks green. (1) `node` job: leave `pq-core` out of typecheck, build and test, as is done for `ops-console`; its WASM package is built only in `pq-wasm`. (2) `pq-conformance` job: build `@rwa-vault/types` before `pnpm pq:addon`. Done when every job of run `52001006595`'s workflow is green on a pull request | now |
| **21** | S4 investor approval and the simulated slip ([[Specs/T5.3a - Investor Approval and Slip on Arbitrum\|T5.3a spec]]), S3 freeze, S2 checked on 421614 | ✅ closed 2026-12-27; the S2 fork check moves to T5.3b |
| **21a** | Screen defects DBG-19 to DBG-25 and the "Register asset" preview, as ruled 2026-12-27 14:03 in Thread T7 | ✅ closed 2026-12-27 |
| **21b** | S7 Deploy screen ([[Specs/T5.4 - Deploy Screen Spec\|Deploy screen spec]]) | ✅ closed 2026-12-27 |
| **23a** | **First:** make the GitHub contract check green: fixed library paths, clean build, new ABI files. Details: [[Threads/Thread - T5 Wiring & Deployment\|Thread T5]], last HANDOFF | ✅ closed 2026-12-27 by Fahad's permission; GitHub run after his push still to come |
| **22** | S1 custodian desk and its local signing program ([[Specs/T8.6 - Custodian Research and Desk Design\|T8.6 research]]) | **now** |
| **23** | S5 owner approvals, our own page; shares the signing code of S7 | **now** |

## Checks before every handoff
```bash
pnpm contracts:test && pnpm contracts:fmt && pnpm abis:check
pnpm test:custodian && pnpm test:onboard
pnpm --filter @rwa-vault/ops-console test
pnpm format:check
cd contracts && FORGE_SNAPSHOT_CHECK=true forge test --match-path test/gas/M3Gas.t.sol --isolate
cd contracts && FOUNDRY_PROFILE=ms1 forge test --match-test "^invariant_"
```
Never run a bare `forge test`: it corrupts the gas snapshot.

## Rules
1. Build what the spec says. Where it is silent, `ASK` in the thread; do not guess.
2. Never tick a task. Only the 🧭 Researcher does, after checking.
3. Do not commit or push. Fahad does it himself ([[Questions/Q36 - When do we commit and push the Module 3 work|Q36]]).
4. No keys in files, notes or output. No public network.

## Left out on purpose
- **Demo, set aside by Fahad on 2026-12-25, wanted again on 2026-12-26 after batches 1 to 4** (now tasks T5.3a to T5.3c, T6.4, T7.4): public Arbitrum Sepolia support (T5.3 §5), the self-run and browser click-through, and T7.4.
- **Not Coder work:** the five decision records (T7.3) and T8.6 custodian research (now needed before task 22).
- **Later or postponed:** T3.5, T6.2 (version 2), D1, D2, T0.8.

Up: [[M3 Task Board and Todo]] · Related: [[Threads/Thread - T7 Acceptance & MS1 Readiness|Thread T7]], [[Threads/Thread - T8 Custodian Attestation Portal|Thread T8]], [[Coder Agent]]
