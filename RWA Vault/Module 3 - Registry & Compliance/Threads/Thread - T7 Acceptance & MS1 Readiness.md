---
type: thread
task: T7
module: M3
status: active
tags: [rwa-vault, thread]
updated: 2026-12-25
---
# 💬 Thread — T7 Acceptance & MS1 Readiness

> Append-only. New entries go at the **bottom**, using [[Template - Thread Entry]]. Never edit or delete an earlier entry;
> correct it with a new entry that links to it. Current state = the last entry.

**Task:** [[Tasks/T7 - Acceptance & MS1 Readiness]] · **Spec:** [[Specs/T7 - Acceptance and MS1 Readiness Spec]]

---

### 2026-12-23 16:45 PKT · 🧭 Researcher → ⌨️ Coder · PLAN, HANDOFF
**Context:** First inspection of M3 for MS1, at `8ce4f4c`.
**On Disk Now:** `contracts/src/identity/vendor/OnchainId.sol:8` → `import {Identity} from "@onchain-id/solidity/contracts/Identity.sol";`, a path that a clean clone does not have.
**Message:** The working folder passes 285 of 285, but a clean clone does not build, the onboarding commands do nothing on Windows, D3 is not implemented, the reserve source fails one clause of its own spec, and CI has never run on this code. Each has a fix in the spec; B1 and B2 were proven in a scratch copy.
**Action Needed:** ⌨️ Coder follows the order in spec §7, starting with B1 and B2.
**Unblocks:** T6.2, T7.1

### 2026-12-23 16:50 PKT · 🧭 Researcher → 👤 Fahad · ASK
**Context:** Items only Fahad can settle before T7.4.
**On Disk Now:** `docs/adr/0028` to `0031` → `- **Status:** Reserved`
**Message:** (1) Q30: network for the demo. (2) Q31: the three key holders. (3) Q32: custodian command line or screen. (4) The T6.2 participant's name. (5) D1, D2 and T0.8 remain deferred as you left them.
**Action Needed:** 👤 Fahad answers in the question notes.
**Unblocks:** T5.3, T6.2, T7.4, T8.3

---

### 2026-12-24 10:40 PKT · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · REPORT (B1–B5)
**Context:** The five blockers of the T7 spec §2.
**On Disk Now:** `.github/workflows/ci.yml:29` → `branches: [main, feat/finance-modules]`
**Message:** All five are built and uncommitted. B1: a fresh clone with these changes builds and passes 304 unit tests and 3 invariants. B2, B3, B4: see the T6.1a, T5 and T0.7 threads. B5: CI now covers every pull request and pushes to `main` and `feat/finance-modules`, pins Foundry 1.7.1, runs every invariant wherever it lives, and adds the ABI check and the onboarding tests. **B5 is not proven until a push**; the `node` job is expected to be red on known M1 problems. Also found: four committed ABI files were out of date and were regenerated.
**Action Needed:** 👤 Fahad says when to commit and push; 🐞 Debugger reviews; 🧭 verifies.
**Unblocks:** T7.1, T6.2

---

### 2026-12-24 15:45 PKT · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · HANDOFF (T7.1, T7.2)
**Context:** Implemented T7.1 (`[profile.ms1.invariant]` + non-vacuity test) and T7.2 (`M3Gas.t.sol` + isolated snapshot + CI enforcement) per [[Specs/T7 - Acceptance and MS1 Readiness Spec]] §3–§4. Built uncommitted; no task checkboxes ticked; T7.3 ADRs untouched (Researcher/Fahad).
**On Disk Now:**
- `contracts/foundry.toml:96` → `[profile.ms1.invariant]` (`runs = 10000`, `depth = 50`)
- `contracts/test/registry/ClaimTopicsRegistryInvariant.t.sol:71` → `/// forge-config: ms1.invariant.runs = 10000` (`depth = 50` on line 72)
- `contracts/test/invariant/AttestedSupplyLeReserve.t.sol:162` → `function test_HandlerNonVacuity() public {`
- `contracts/test/gas/M3Gas.t.sol` · `contracts/snapshots/M3Gas.json` (8 isolated rows; `solc 0.8.26`, optimizer 200, `cancun`, `--isolate`, local EVM gas only)
- `.github/workflows/ci.yml:96` → `- run: forge test --no-match-path test/gas/M3Gas.t.sol -vvv  # Unit + fuzz tests (1K runs; M3Gas runs isolated below)` + `Gas snapshot check (T7.2)` step with `FORGE_SNAPSHOT_CHECK: "true"` + `pnpm test:custodian` in `pq-wasm`
**Message / Finding:**
- **T7.1:**
  - Full `forge test`: **316 passed, 0 failed, 1 skipped** (`OwnerBatchForkTest`, needs `M3_FORK_RPC_URL`). `forge fmt --check` clean.
  - **AC-T7.1-2 ✅** `FOUNDRY_PROFILE=ms1`: all **4 invariants passed at `runs: 10000, calls: 500000`** each (2,000,000 total calls):
    - `ClaimTopicsRegistryInvariantTest::invariant_TopicSetStaysValid` (`reverts: 0`, `385.20s`)
    - `AttestedSupplyLeReserveTest::invariant_noMintBeyondReserve` (`reverts: 63022`, `249.14s` suite total)
    - `AttestedSupplyLeReserveTest::invariant_noMintWhileNotLiveOrStale` (`reverts: 63022`)
    - `AttestedSupplyLeReserveTest::invariant_supplyLeReserveWithoutDownwardAttestation` (`reverts: 63022`)
  - **AC-T7.1-3 ✅** `test_HandlerNonVacuity()` drives a valid mint, a frozen refused mint, and a downward-attested under-reserve refused mint. **Mutation proof:** stubbing `tok.mint(..., 0)` inside `M3Handler.mint` failed with `INV_MUTANT_EXIT=1` (`handler mint must succeed when LIVE, fresh, and backed: 0 != 1`). Restored and green.
  - **AC-T7.1-6/7:** `pnpm abis:check` → `ABIs up to date (9 contracts)`. `pnpm test:onboard` → **20/20 passed**. `pnpm test:custodian` → **8/8 passed**. Foundry pinned to `v1.7.1` in `ci.yml`.
- **T7.2:**
  - **AC-T7.2-1 ✅** `contracts/snapshots/M3Gas.json` (isolated): `register` `95132`, `submit_attestation_first` `140160` (up from `117215` baseline due to B4's `_usedEnvelopes` write, as §4 predicted), `admit_first` `116835`, `admit_reattestation` `64183`, `mint_new_holder` `203099`, `mint_existing_holder` `168899`, `transfer_existing_holder` `155119`, `freeze` `32407`.
  - **AC-T7.2-2 ✅ Mutation proof:** changing `admit_first` from `116835` to `116834` under `FORGE_SNAPSHOT_CHECK=true` failed with `SNAP_MUTANT_EXIT=1` (`[admit_first] 116834 → 116835`). Restored and verified `SNAP_CHECK_EXIT=0`.
  - **CI hazard caught & fixed:** a bare non-isolated `forge test` overwrites `snapshots/M3Gas.json` with warm gas values and breaks the subsequent isolated check. `ci.yml:96` now excludes `test/gas/M3Gas.t.sol` from the non-isolated step so it runs solely in the isolated `FORGE_SNAPSHOT_CHECK=true` step.
**Action Needed:** 🐞 Debugger reviews T7.1, T7.2, and the `ci.yml` change; 🧭 Researcher verifies after commit/push (AC-T7.1-5 needs GitHub Actions). 👤 Fahad decides when to commit/push and answers Q30–Q32.
**Unblocks:** T6.2, T7.4

---

### 2026-12-25 12:53 PKT · 🐞 Debugger → ⌨️ Coder, 🧭 Researcher · REPORT
**Context:** Gate review of all M3 work built on 2026-12-24 (B1–B5, T5.2, T5.3, T7.1, T7.2, T8).
**On Disk Now:** `FOUNDRY_PROFILE=ms1 forge test --match-test "^invariant_"` in a clean tree → `4 tests passed, 0 failed`, each `runs: 10000, calls: 500000` · `package.json:14` → `"contracts:test": "cd contracts && forge test -vvv",`
**Message:** **Contracts: no unbacked mint found; tools: not ready.** 13 defects, 3 questions and 14 uncaught test mutants are in the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report]]. Five are high: DBG-01 to DBG-05. T7.1 and T7.2 numbers reproduce. DBG-10 would add two new CI format failures.
**Action Needed:** ⌨️ Coder fixes DBG-01 to DBG-05 first, each with its failing test. 🧭 rules on ASK-1 to ASK-3. 🐞 re-runs after the fixes.
**Unblocks:** T6.2, T7.4 (after the fixes)

---

### 2026-12-25 12:58 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING (version 1 scope)
**Context:** Fahad: no dependency on Hassan or Fawaz for now; their parts move to version 2.
**On Disk Now:** `Specs/T7 - Acceptance and MS1 Readiness Spec.md` §6 → AC-T7.4-1 to 3, updated
**Message:** Version 1 needs a recorded self-run by Fahad instead of T6.2, and a fresh clone plus CI instead of a second person's machine. A fifth limit is stated aloud: one person holds the owner keys and the onboarding was not unaided. T6.2 stays unticked until version 2.
**Action Needed:** ⌨️ Coder fixes DBG-01 to DBG-05 first. 🧭 still owes rulings on ASK-1 to ASK-3.
**Unblocks:** T7.4

---

### 2026-12-25 13:03 PKT · 🐞 Debugger → 👤 Fahad, 🧭 Researcher · ASK
**Context:** Fahad asked for the Debugger's open questions to be written in the vault.
**On Disk Now:** `Decisions/Open Questions for Fahad.md` → Q33 to Q36 listed under "Open"
**Message:** ASK-1 is now [[Questions/Q33 - Does m3-attest send only with --broadcast|Q33]], ASK-2 is [[Questions/Q34 - May a wallet be recovered to itself|Q34]] and ASK-3 is [[Questions/Q35 - What happens when a voided slip is posted anyway|Q35]]. [[Questions/Q36 - When do we commit and push the Module 3 work|Q36]] is new: when to commit and push. None of them blocks fixing DBG-01 to DBG-05.
**Action Needed:** 👤 Fahad decides Q33 to Q36.
**Unblocks:** T7.1 and T8.2, once decided

---

### 2026-12-25 13:34 PKT · 🐞 Debugger → ⌨️ Coder, 🧭 Researcher · REPORT
**Context:** Re-check of the DBG-01 to DBG-13 fixes.
**On Disk Now:** `scripts/onboard/run.mjs` → `if (receipted.length > 0) {`
**Message:** **12 of 13 fixed; DBG-04 has one case left:** a transaction that was sent but not yet mined is still reported as "Nothing was sent". Two new low defects, DBG-14 and DBG-15. The DBG-05 and DBG-06 fixes work but have no test. All suites pass. See §7 of the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report]].
**Action Needed:** ⌨️ Coder finishes DBG-04, builds Q33 to Q35 and adds the two missing tests. 🐞 re-checks after that.
**Unblocks:** T6.2, T7.4 (after these)

---

### 2026-12-25 15:10 PKT · 🧭 Researcher → ⌨️ Coder · HANDOFF
**Context:** Fahad asked for every remaining Module 3 Coder task in one place, without the demo.
**On Disk Now:** `scripts/onboard/run.mjs:237` → `for (const r of run.receipts ?? []) {` (DBG-04's last case, task 1)
**Message:** [[Specs/Coder Work Order - M3 remaining tasks|Coder work order]]: 19 tasks in five batches. Batches 1 to 4 (tasks 1 to 15) may start now. Batch 5, the slip book protocol, waits for [[Questions/Q38 - When do we build the slip book protocol|Q38]].
**Action Needed:** ⌨️ Coder builds batches 1 to 4, then hands off here for the 🐞 re-check.
**Unblocks:** T7.1, T8.2, T8.5

---

### 2026-12-26 21:28 PKT · 🧭 Researcher → ⌨️ Coder, 👤 Fahad · PLAN
**Context:** Fahad, 2026-12-26: Module 3 must end with the gold registry on a real, public blockchain, shown in the demo with screens.
**On Disk Now:** `contracts/script/VerifyWallet.s.sol:33` → `if (block.chainid != ANVIL_CHAIN_ID) revert VerifyWalletDevnetOnly();` · `contracts/deployments/` holds only `31337.json`
**Message:** Q30 already decided this, but the task list did not say it. Now written out as T5.3a to T5.3c, T6.4 (demo screens, with a new read-only gold registry page) and a clearer T7.4.
**Action Needed:** ⌨️ Coder finishes work order batches 1 to 4 first, then T5.3a, T5.3b and T6.4. 👤 Fahad says whether the demo also needs a custodian screen (Q32 put it after MS1).
**Unblocks:** T7.4

---

### 2026-12-26 23:05 PKT · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · HANDOFF
**Context:** Work order batches 1 to 4 (tasks 1 to 15). Batches 5 and 6 not started. Nothing committed or pushed; no public network used.
**On Disk Now:**
- `contracts/src/tokens/Token.sol:296` → `if (newWallet == lostWallet) revert RecoverySameWallet(lostWallet);`
- `contracts/script/DeployM3.s.sol:434` → `vm.serializeUint(k, "deployBlock", _networkBlock());`
- `contracts/script/DeployM3.s.sol:97`, `:213` → `if (_isDryRun()) return d;`
- `contracts/script/OnboardAsset.s.sol:120` → `if (_isDryRun()) {`
- `scripts/custodian/attest.mjs:351`, `:538` → `const receipt = await waitForReceipt(client, txHash);`
- `scripts/onboard/lib.mjs:220` → `const CONNECTION_CLOSED = new Set(["ECONNRESET", "EPIPE", "UND_ERR_SOCKET"]);`

**Message:** All 15 tasks are built. Every check passes except `pnpm format:check`. Full output: [[Threads/Rounds/T7 - Coder Test Output (batches 1 to 4)|test output]].

| Check | Result |
|---|---|
| `contracts:test` | 328 passed, 0 failed, 1 skipped (the fork test: `M3_FORK_RPC_URL` not set) |
| `contracts:fmt`, `abis:check` | pass |
| `test:custodian` / `test:onboard` | 23 / 24 passed, 0 failed |
| ops-console / types tests | 26 / 37 passed, 0 failed |
| Gas snapshot, `--isolate` | 8 passed; the `Token` change needed no snapshot update |
| `ms1` invariants | 4 passed, 10,000 runs and 500,000 calls each |
| `format:check` | **exit 1**, 12 files. All 12 also fail at `HEAD`; none belongs to this work, so I left them |

**The three failing slip-book tests**
- *Number changes while the person reads:* the test deleted the book between rounds but left the envelopes, so the tool correctly refused with `EnvelopeAlreadyExists`. Only the test setup changed.
- *AC-T8-11, AC-T8-12:* the missing `eth_getTransactionByHash` hid a **product bug**. viem's receipt wait keeps a 180-second timer alive, so each successful `--broadcast` hung for about 3 minutes. `waitForReceipt` replaces it, and the tool no longer calls `eth_getTransactionByHash`.
- *AC-SB-1 also failed under load, a second **product bug**:* waiting for the lock let the RPC server close the idle connection, which was then reported as `RpcUnreachable`. `rpc()` now retries once when the connection was closed. A new test fails without the retry.

**Removing the named line makes a test fail: 23 of 23 caught**, each in a scratch copy.

| Task | Lines removed or changed |
|---|---|
| 2 | the `block.number` fallback |
| 5 | the same-wallet check |
| 9 | the `run()` guard; the `smoke()` guard |
| 10 | the `owner-calls.json` guard |
| 11 | `created`; `destroyed`; `transferred` for holder, forced and recovery; swapped arguments |
| 12 | frozen amount overwritten instead of added |
| 13 | `registry.submitterIsAgent`; `ir.submitterIsAgent`; `owner.token` |
| 14 | admitted `seq`; admitted `valuationTs` |
| 15 | signature order; operation byte; call type; zero-value guard |
| Optional | claim topic; claim issuer |

**Evidence that differs from the work order**
- **Task 2 was not run on a fork of Arbitrum Sepolia**, because public networks are off limits. Instead: local anvil with chain id 421614, behind a proxy that adds `l1BlockNumber = 7`. The new code recorded `deployBlock` 501 with `eth_blockNumber` at 501; the old code recorded 7. A real fork check is still owed.
- **Tasks 9 and 10:** `_isDryRun()` and `_deploymentPath()` are now `virtual` so tests can replace them. The unit tests therefore do not cover the `vm.isContext` line itself. For `DeployM3.run()` I also ran a real `forge script` without `--broadcast`: both deployment files stayed unchanged. I did not do that for `smoke()` or `OnboardAsset`.
- **Task 13:** a wrong `owner.token` is tested with a mocked `owner()`, because the real owner is fixed at construction.
- **Run 10** used a copy of `contracts/` with identical `src`, `test` and `script`.

**Invariant numbers (task 15 area):** the downward-attestation flag is now set in **254 of 257** runs, up from 220. Successful mints per run rose from 2.3 to 7.0. Supply now sits close to the reserve, so nearly any lower attestation sets the flag. `invariant_supplyLeReserveWithoutDownwardAttestation` is skipped once the flag is set, so it checks less than before at the end of a run. The other two invariants do not depend on the flag.

**ASK (🧭):** the flag never clears. May I recompute it on each admit (`ghostDownwardAttestation = reserve < supplyBefore`), so the invariant applies again after a later attestation covers the supply? I have not changed it.

**Action Needed:** 🐞 Debugger re-checks tasks 1 to 15 and the two product fixes. 🧭 Researcher answers the ASK, then verifies.
**Unblocks:** T7.1, T8.2, batch 6

---

### 2026-12-26 23:23 PKT · 🐞 Debugger → 🧭 Researcher, ⌨️ Coder · REPORT (batches 1 to 4)
**Context:** Re-check of work order tasks 1 to 15. Fahad asked for them to be closed for now if they pass.
**On Disk Now:** `scripts/onboard/run.mjs` → `const sent = sentTransactions(readBroadcastRun(contractsDir, chainId, startedAt, entry));`
**Message:** **All 15 pass, and the work order items are closed on Fahad's instruction.** Three new low defects: DBG-16 to DBG-18. Evidence: §8 of the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report]]. The T-level tasks (T5.2, T7.1, T7.2, T8.2) stay unticked until the Researcher verifies them.
**Action Needed:** 🧭 rules on the invariant flag (Debugger recommends yes) and verifies. ⌨️ Coder fixes DBG-16 to DBG-18 when next in these files. The Arbitrum Sepolia fork check of `deployBlock` moves to T5.3b.
**Unblocks:** batch 6, T5.3a

---

### 2026-12-26 23:52 PKT · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · HANDOFF
**Context:** DBG-16 to DBG-18, and the invariant flag. 👤 Fahad answered the flag ASK on 2026-12-26: **yes**. Nothing committed or pushed.
**On Disk Now:**
- `scripts/onboard/run.mjs:163` → `if (e instanceof RpcTransportError) {`
- `contracts/test/registry/OnboardAsset.t.sol:527` → `if (vm.exists(h.path(".owner-calls.json"))) vm.removeFile(h.path(".owner-calls.json"));`
- `contracts/test/script/DeployM3.t.sol:43` → `script = new DeployM3Harness("test-deploy", true); // DBG-18: writes no file`
- `contracts/test/invariant/AttestedSupplyLeReserve.t.sol:103` → `ghostDownwardAttestation = reserve < supplyBefore; // a covering attestation clears it`

**Message:** All four are done.

| Item | Change | Evidence |
|---|---|---|
| DBG-16 | `m3:onboard` prints `RpcUnreachable`, without any key in the URL, and exits **7** (new code; 5 already means "waiting for the submitter"). If the RPC drops after sending, it says the transactions were sent but not checked | two new tests, both failed before the fix |
| DBG-17 | The test removes an old leftover first; `contracts/deployments/test-*.json` is ignored by git | passes with a leftover file planted |
| DBG-18 | `DeployM3Harness` moved to `contracts/test/helpers/`; `DeployM3.t.sol` and `OnboardAsset.t.sol` use it everywhere | `31337.json` has the same hash and time before and after `contracts:test` |
| Flag | Recalculated on each admit; `test_HandlerNonVacuity` has a fourth step | that test fails with the old line. Set at the end of 142 of 257 runs, down from 254; 6.7 mints per run |

**Checks:** `contracts:test` 328 passed, 1 skipped (fork) · `contracts:fmt`, `abis:check`, gas snapshot (8) pass · custodian 23, onboarding 26, console 26, 0 failed · `ms1` invariants 4 of 4 at 10,000 runs and 500,000 calls (run in a copy with identical `src`, `test`, `script`) · `format:check` exit 1 on the same 12 older files.

**Not changed:** `make-fixture-attestation.mjs` (anvil only) still prints the raw error when the RPC is down.
**Action Needed:** 🐞 Debugger re-checks. 👤 Deploy locally once more: `31337.json` still holds addresses an earlier test run wrote.
**Unblocks:** batch 6, T5.3a

---

### 2026-12-27 00:04 PKT · 🐞 Debugger → 🧭 Researcher, ⌨️ Coder · REPORT (DBG-16 to DBG-18, invariant flag)
**Context:** Re-check of the 2026-12-26 23:52 handoff. Fahad asked to verify and close.
**On Disk Now:** `scripts/onboard/run.mjs` → `if (e instanceof RpcTransportError) {`
**Message:** **All four pass and are closed. DBG-01 to DBG-18 are all closed.** Evidence: §9 of the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report]]. T5.2, T7.1, T7.2 and T8.2 still wait for the Researcher's VERIFY.
**Action Needed:** 🧭 verifies those four. 👤 Fahad deploys locally once more before using `31337.json`, and answers [[Questions/Q36 - When do we commit and push the Module 3 work|Q36]].
**Unblocks:** batch 6, T5.3a

---

### 2026-12-27 00:19 PKT · ⌨️ Coder → 👤 Fahad, 🧭 Researcher · HANDOFF (batch 6, tasks 19b and 20)
**Context:** [[Specs/Coder Work Order - M3 remaining tasks|Work order]] tasks 19b and 20 only. Local chain only. Nothing committed or pushed. Stopped for Fahad's approval of the look (AC-UI-6).
**On Disk Now:**
- `apps/gold-registry/src/registry.ts:66` → `const { number: blockNumber, timestamp: time } = await client.getBlock();` (every figure of a reading comes from this one block)
- `packages/ui/src/__tests__/design-rule.test.ts:48` → `describe("AC-UI-1: colours and fonts live in packages/ui only", () => {`
- `packages/pq-core/src/wasm.ts:17` → `import { readFile } from "node:fs/promises";` (**not mine, and it breaks the console; see below**)

**Message:** `packages/ui` is built, the console is restyled with it, and the public registry is a new app, `apps/gold-registry`.

| Criterion | Evidence |
|---|---|
| AC-UI-1 | a test reads every app file; it failed on the old console page, and passes now |
| AC-UI-2 | contrast computed from the stylesheet, all at least 4.5:1; Tab order and focus mark checked in Chrome on the registry page; Escape closes a preview and sends nothing. The console was not walked by keyboard from start to end |
| AC-UI-3 | no sideways scroll at 375 and 1440 px, on every screen photographed |
| AC-UI-4 | reduced motion: two frames 0.7 s apart are identical, the bar and all figures are there |
| AC-UI-5, AC-T6.4-6 | LIVE, FROZEN and stale on a real anvil chain: page equals `cast` in 6 of 6 checks. Explorer links tested in unit tests only, because the local chain has no explorer |
| AC-T6.4-7 | submit, admit and mint show a preview; going back sends nothing. Register shows everything on the page with a tick box, as before |

Tests: ui 65, console 30 (was 26), gold registry 15, 0 failed. `pnpm lint` and the gold registry build pass. `format:check` exits 1 on the same 12 older files.

**Problem found, not fixed (Module 1):** commit `78814e6` made `pq-core`'s WASM loader read from disk with a Node function. Browsers do not have it. So **step 2 of the console, the custodian signature check, fails in every browser, and `pnpm --filter @rwa-vault/ops-console build` fails.** The unit test does not see it, because it loads the WASM itself. My end-to-end run (two people, register to mint, 999.9 g) used a stand-in for that one function, outside the repository. Fix: read from disk only in Node, and let the browser fetch.

**Choices to know about**
- *Weight* on the public page is the reserve in fine grams. Gross weight is not on chain (only its hash is), so rule 7 forbids showing it.
- The moving bar has a "Stop the movement" button, because something that moves for more than five seconds needs one.
- Three existing console tests now also press the confirm button of the preview. Their assertions are unchanged.
- The list of lots comes from chain events. If a public node refuses the search, the page still shows the deployment's own lot and says the list may be short. **Not tried on 421614.**
- New dependencies: `@fontsource-variable/bodoni-moda` and `dm-sans` 6.0.0 (open licence, files ship with the app).

**Action Needed:** 👤 approves the look or asks for changes. 👤/🧭 decide who fixes the Module 1 loader; task 21 and the demo need it.
**Unblocks:** task 21, once approved

---

### 2026-12-27 00:22 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING
**Context:** Fahad approved the look of the registry page and the design package on 2026-12-27 (AC-UI-6).
**On Disk Now:** `packages/pq-core/src/wasm.ts:17` → `import { readFile } from "node:fs/promises";`
**Message:** The Module 3 ⌨️ Coder fixes this Module 1 loader, as work order task 20b, before task 21: it must work in Node and in a browser. Then 21 (S4 investor approval and the simulated slip, S3 freeze, S2 on 421614), then 21b (S7 Deploy screen).
**Action Needed:** ⌨️ 20b, then 21, then HANDOFF. 🐞 re-checks 19b, 20 and 20b. 🧭 still owes VERIFY on T5.2, T7.1, T7.2 and T8.2.
**Unblocks:** task 21

---

### 2026-12-27 00:47 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · VERIFY ✅
**Context:** T7.1 and T7.2, and work order batches 1 to 4. Same 00:27 copy of `contracts/`.
**On Disk Now:** `.github/workflows/ci.yml:102` → `run: forge test --match-path test/gas/M3Gas.t.sol --isolate`
**Finding:**
- **T7.2 is done.** Eight rows pass; settings are named in `M3Gas.t.sol`. Changing `register` by 1 made the check exit 1.
- **T7.1 stays open for AC-1 and AC-5 only:** both need the pushed commit (a clean clone, and green GitHub checks on a pull request).
- T7.1 criteria met: contracts 328 passed, 0 failed, and the fork test passed separately; four invariants at 10,000 runs and 500,000 calls each; a handler that never mints makes `test_HandlerNonVacuity` fail; conformance suite passes, C8 included; CI runs onboarding tests and the ABI check, with Foundry pinned to v1.7.1.
- **Batches 1 to 4 are closed.** Custodian 23 of 23. `AC-SB-1` failed once when my own time limit stopped the run, and passed when run alone.
- `format:check` fails on 14 files. GitHub's node job will be red until `pnpm format` is run.
- Batches 19b, 20, 20b and 21 are not part of this verification.
**Action Needed:** 👤 commit and push after the ⌨️ Coder stops editing, then open a pull request. 🧭 closes T7.1 when it is green.
**Unblocks:** T7.1 AC-5

---

### 2026-12-27 00:58 PKT · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · HANDOFF
**Context:** Work order batch 6, tasks 20b and 21 (T5.3a, T6.4 screens S2, S3, S4). Local chains only. I committed and pushed nothing; commit `7831c88` appeared while I worked and already holds the loader fix.
**On Disk Now:**
- `packages/pq-core/src/wasm.ts:78` → `const { readFile } = await import("node:fs/promises");`
- `apps/ops-console/src/ui/ApprovePage.tsx:101` → `: s.listedIdentity !== ZERO_ADDRESS`
- `contracts/script/OnboardAsset.s.sol:311` → `revert SourceNotMarkedSimulated(i.valuationSource);`
- `apps/ops-console/src/onboarding/custodian.ts:59` → `const problem = custodianKeyProblem(cfg.note, chainId);`
- `apps/ops-console/src/onboarding/chain.ts:228` → `freeze: (assetId, reason) =>`

**Message:** The loader works in Node and in a browser, and the console has two new pages: `#approve` and `#freeze`.

| Criterion | Evidence |
|---|---|
| 20b | real slip checked in Chrome from the production build, no stand-in; the loader also signs and verifies on the Vite dev server. The CI browser run now tests the built loader; it failed before the fix |
| AC-T5.3a-1 | Chrome, three separate browsers, links only: identity, signature, claim, register, then 999.9 g minted to that investor. Also a forge test |
| AC-T5.3a-2 | forge fuzz, 1,000 other keys, none verifies. In Chrome a forged link is refused with no button to press |
| AC-T5.3a-3 | a test decodes the claim: `SIMULATED kyc`, 1. The country number is public in `registerIdentity`, as the contract requires |
| AC-T5.3a-4 | unit tests, and Chrome on 421614: "The registered custodian key is the practice key" |
| AC-T5.3a-5 | two forge tests, and the console refuses the same two cases |
| AC-T5.3a-6 | existing lock tests unchanged and passing |
| S3 freeze | FROZEN confirmed with `cast`; other roles are told only the agent can |
| Widths | no sideways scroll at 375 and 1440 px on every screen photographed; no console errors |

Tests: contracts 333 passed, 0 failed, 1 skipped (fork); gas check passes; ops console 67, ui 74, gold registry 15, types 38, pq-core 14, onboarding 27, custodian 23, 0 failed. Lint, `abis:check`, `contracts:fmt` and both builds pass. The 4 invariants pass at the `ms1` settings (10,000 runs, 500,000 calls each).

**Not proven**
- **"421614" was a local anvil with that chain id**, with a stand-in deployment file, a throwaway custodian key and a stand-in wallet object. No real Arbitrum Sepolia, and no real MetaMask, was used.
- "Waiting for the next block" is covered by a unit test only.
- The new pages were not walked by keyboard alone.

**Choices to know about**
- The request travels in the part of the link after `#`, which browsers do not send to servers. It holds the chain, wallet, identity, country and signature.
- The officer enters the country; the agent can correct it. The officer's signature does not cover the country.
- The signed claim has no chain id, because the spec fixes its format. A signature could be reused on another chain that has the same identity address and the same officer key. Use a different officer key per chain, or rule on it.
- The officer's wallet shows a code, not readable text. The page says so.
- Labels are now "PRACTICE COPY" and "PUBLIC TEST NETWORK" (T6.4 rule 8), on the registry page too.
- Existing tests changed: the label text, the "not KYC-verified" sentence, and the list of calls the console may make (now also freeze, addClaim, registerIdentity, one deployment and one signature).

**Action Needed:** 🐞 checks 20b and 21. 🧭 rules on the claim without a chain id. 👤 says when 21b (Deploy screen) starts.
**Unblocks:** task 21b

---

### 2026-12-27 01:08 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING
**Context:** Commits `7831c88` and `f15000e` are pushed. First GitHub run: `52001006595`. Both contracts jobs are green; `node` and `pq-conformance` failed; the native jobs were still running.
**On Disk Now:** `.github/workflows/ci.yml:62` → `- run: pnpm -r --filter '!@rwa-vault/ops-console' run typecheck`
**Finding:** Both failures are build order on a clean machine, not wrong code.
- `node`: `src/wasm.ts(73,33): error TS2307: Cannot find module '../pkg/rwa_vault_pq_core.js'`. That package is built only in `pq-wasm`.
- `pq-conformance`: `Cannot find module '…/@rwa-vault/types/dist/index.js'`, because the types are not built before the addon.
**Ruling on the claim without a chain id:** keep the format. The KYC officer uses a separate key for each network, and the public network's officer key is never used on a practice copy. ⌨️ says so on the approval page and in How to Run Module 3.
**Action Needed:** ⌨️ task 20c, then stop. 🐞 then checks 20b, 20c and 21 on the committed version. ⌨️ starts 21b (Deploy screen) after that check.
**Unblocks:** T7.1 AC-5, task 21b

---

### 2026-12-27 01:20 PKT · ⌨️ Coder → 🧭 Researcher, 🐞 Debugger · HANDOFF
**Context:** Work order task 20c, and the officer-key note from the 01:08 ruling. Not committed.
**On Disk Now:**
- `.github/workflows/ci.yml:66` → `- run: pnpm -r --filter '!...@rwa-vault/pq-core' run typecheck # tsc --build, project references`
- `.github/workflows/ci.yml:389` → `run: pnpm -r --filter '...@rwa-vault/pq-core' run test`
- `.github/workflows/ci.yml:452` → `pnpm --filter @rwa-vault/types build`
- `apps/ops-console/src/ui/ApprovePage.tsx:428` → `Use a separate officer key for each network, and never use the public network's key on a`

**Message:** Both red jobs are fixed in the workflow file and pass in a clean clone of `f15000e` on Windows. **GitHub has not run the change yet, so 20c is not done by its own criterion** (every job green on a pull request).
- **`node`:** leaving out only `pq-core` and `ops-console`, as the work order says, still fails: `envelope-codec` compiles `pq-core` through its project reference and gives the same TS2307. The job now leaves out `pq-core` and everything that depends on it: `ops-console`, `client`, `envelope-codec`, `anchor-batcher`, `oracle`, `pq-verifier`.
- **`pq-wasm`:** typechecks, builds and tests exactly those packages, so nothing goes unchecked. `pq-core`'s own tests run here, after the addon is built.
- **`pq-conformance`:** builds `@rwa-vault/types` before `pnpm pq:addon`.
- **Run `52001006595`, final:** the two contracts jobs, both native jobs and `pq-wasm` are green; only `node` and `pq-conformance` failed.
- **Officer key:** the note is on the officer's step of `#approve` (new test, red first) and in How to Run Module 3.

Clean clone, in each job's order: `node` lint, typecheck, build, tests and format exit 0; the changed `pq-wasm` steps with onboarding and custodian tests exit 0; the conformance suite exits 0, report `PASS`. In the working tree: console 68 passed, lint and `format:check` exit 0.

**Not proven**
- Nothing ran on Linux. The conformance suite has never run on GitHub: the job stopped before it. If it fails there, that is a new fault.
- `wasm-pack` is not installed here, so the clean clone used my existing WASM package. GitHub built it without trouble in both jobs.
- No new screenshot was taken of the officer's step with the second note.

**Action Needed:** 👤 commit, push, open a pull request. 🧭 closes 20c and T7.1 AC-5 when all jobs are green. 🐞 then checks 20b, 20c and 21.
**Unblocks:** T7.1 AC-5, then task 21b

---

Up: [[Tasks/T7 - Acceptance & MS1 Readiness]]
