---
type: round
task: T7
module: M3
status: active
tags: [rwa-vault, m3, debugger]
updated: 2026-12-25
---
# 🐞 Debugger Report — Module 3 gate review (2026-12-25)

**In plain words.** The core promise holds: nobody could mint gold that was not attested, and the checks around that
survive deliberate sabotage. The defects are in the tools around the contracts: the slip book, the commands and the
console can record or say something untrue. No fix was applied. Everything below was reproduced on scratch copies and
private local chains.

**Reviewed:** the uncommitted working tree on `8ce4f4c`. **For:** ⌨️ Coder (fixes), 🧭 Researcher (§4, and VERIFY).

## 1. What passed

| Check | Result |
|---|---|
| Clean tree (no `lib/onchain-id`): build and unit tests | 304 passed, 1 skipped |
| Working folder, full `forge test` | 316 passed, 1 skipped |
| `FOUNDRY_PROFILE=ms1`, all four invariants, clean tree | `runs: 10000, calls: 500000` each, passed |
| Onboarding · custodian · console tests | 20/20 · 8/8 · 24/24 |
| ABI check, `forge fmt --check`, console typecheck | clean |
| `OwnerBatchForkTest` on a fork of Arbitrum Sepolia (AC-T5.2-7) | passed |
| Multisig rehearsal on that fork, chain id 31337, no owner key | one signature refused (`TooFewSignatures`), the same signature twice refused (`GS026`), two accepted; `finalize()` refused before the batch, passed after it, sent nothing the second time; the Safe owns all eight contracts |

The rehearsal covers AC-T5.3-2 and AC-T5.3-3 for the deploy half. Onboarding a lot **through the Safe** was not run.

**The T5.3 "UnknownIssuer" block is this machine, not the endpoint.** Foundry does not read the Windows certificate store.
A small local relay started with `node --use-system-ca` reaches the RPC with TLS checking on.

## 2. Defects (mechanical, → ⌨️ Coder)

| ID | Severity | Where | Defect |
|---|---|---|---|
| DBG-01 | **High** | `scripts/custodian/cli.mjs:421` | Two valid signed slips can carry the same number |
| DBG-02 | **High** | `scripts/custodian/cli.mjs:472` | A slip already on chain can be marked `void` |
| DBG-03 | **High** | `scripts/custodian/attest.mjs:78` | A mistyped flag sends a real transaction |
| DBG-04 | **High** | `scripts/onboard/run.mjs:108` | Says "Nothing was sent" after transactions were sent |
| DBG-05 | **High** | `contracts/script/DeployM3.s.sol:96`, `:211` | A dry run overwrites the real deployment file |
| DBG-06 | Medium | `contracts/script/OnboardAsset.s.sol:119` | A dry run asks the owners to sign a call that must fail |
| DBG-07 | Medium | `contracts/src/registry/IdentityRegistry.sol:190` | `isVerified` can revert; AC-T1-5 says never |
| DBG-08 | Medium | `apps/ops-console/src/onboarding/chain.ts:149` | The console treats a reverted transaction as success |
| DBG-09 | Medium | `scripts/custodian/cli.mjs:559` | `book --rebuild` cannot work on public Arbitrum Sepolia |
| DBG-10 | Medium | `contracts/snapshots/M3Gas.json`, `docs/reports/M3-devnet-deploy-smoke.md` | Both files fail CI's `pnpm format:check` |
| DBG-11 | Low | `package.json:14` | `pnpm contracts:test` corrupts the gas snapshot |
| DBG-12 | Low | `apps/ops-console/src/ui/AdmitStep.tsx:123` | Two contradictory sentences on a tampered record |
| DBG-13 | Low | `scripts/custodian/` | Raw stack traces instead of named errors |

### DBG-01 — two slips, one number
**Repro:** void seq 1, make the book file read-only, `sign` with gross 2000 → `EPERM`, but `lot-x.seq2.att.json` already
exists. Make the book writable, `sign` with gross 9000 → seq 2 again. Both files verify: `VALID: lot-x seq 2 reserve 1999`
and `VALID: lot-x seq 2 reserve 8999`.
**Cause:** the envelope is written (`:421`) before the book entry (`:423`). A full disk or a crash between them does the same.
**Fix:** call `appendBookEntry` first, then write the envelope with flag `wx`. If the envelope write fails, the number is
used up and the slip is voided, which T8 §6 allows. **Test:** make the envelope path unwritable → next `sign` must not
return the same `seq`; make the book unwritable → no envelope file exists.

### DBG-02 — voiding a posted slip
**Repro:** `sign` → `m3:attest submit` → `void --seq 1` → exit 0. `book` then says `IN_STEP` while the chain holds seq 1.
**Cause:** `cmdVoid` reads only the book, and nothing ever writes `submitted`, so a posted slip still reads `signed`.
**Fix:** `cmdVoid` reads the chain and refuses `CannotVoidSlip` when the source's or registry's sequence is ≥ `--seq`.
**Test:** the repro, expecting exit 4 and an unchanged book.

### DBG-03 — a typo sends
**Repro:** `m3:attest submit <file> --dryrun` → `SUBMIT RECEIPT`, and the source moved from seq 0 to 1.
**Cause:** `parseFlags` keeps unknown flags and no one reads them. `m3:onboard` already refuses them
(`test_UnknownFlagIsRefused`). `m3:custodian` ignores them too.
**Fix:** an allow-list per command; anything else → `UnknownFlag`, exit 1, before any RPC call. See also ASK-1.

### DBG-04 — "Nothing was sent"
**Repro:** onboard with `--broadcast` through an RPC that drops the third transaction → exit 4 and "Nothing was sent",
while the asset was PENDING with its token bound. Dropping the fourth left it **LIVE**, with the same message.
**Cause:** the message is unconditional. On the same path `checkRegistry` is skipped, so a wrong admitted record would
not be reported either (AC-T5.2-5).
**Fix:** with `--broadcast`, list this run's transactions that have a receipt, say "stopped part-way; re-run to continue", and
run `checkRegistry` if the asset is LIVE. Keep "Nothing was sent" for dry runs and for failures before the first send.

### DBG-05 — the dry run that forgets the deployment
**Repro:** deploy with `--broadcast`, then run the same command without it. `deployments/31337.json` now names token
`0x0D4f…5942`, which has no code; the real one was `0x05Aa…A555`. Without `M3_OWNER_PK` the owner-calls file is rewritten too.
On Arbitrum Sepolia that is the only record every tool reads.
**Fix (tested in scratch for `run()`):** `if (vm.isContext(VmSafe.ForgeContext.ScriptDryRun)) return d;` before the writes.
`smoke()` writes at `:211` and needs the same guard. After the change a dry run left the folder empty and a broadcast wrote the file.

### DBG-06 — the call that must fail
**Repro:** dry-run onboarding of a new lot with no owner key → exit 2, "The call to sign is in …owner-calls.json", but the lot
was never registered. The queued `setTokenFor` reverts `AssetNotRegistered`.
**Fix:** in a dry run do not write the file, and say that registration must be broadcast first.

### DBG-07 — `isVerified` reverts
**Repro:** both tests in §5 fail with `EvmError: Revert`.
**Cause:** Solidity's `try` does not catch a call to an address with no code, nor a return value that cannot be decoded.
Both revert in the caller. Existing tests use identities that revert, which `try` does catch.
**Impact:** no one is wrongly verified. The wallet's checks fail with no reason instead of `ReceiverNotVerified`.
**Fix (tested in scratch):** make `_hasValidClaim` an external view `hasValidClaim` and call it through
`try this.hasValidClaim(…)`, returning false in `catch`. Both probes passed, and so did the 88 IdentityRegistry, Token and
deploy tests. It changes the ABI and the gas rows, so run `pnpm abis:gen` and refresh the snapshot.

### DBG-08 — reverted, shown as done
**Repro:** a wallet provider returning a receipt with `status: 0x0` → `chain.admit()` resolves with the hash.
**Fix:** check `receipt.status`; if `reverted`, throw `ChainRevert(undefined)`.

### DBG-09 — rebuilding the book on the public network
**Repro:** the same range on the public RPC → `query spans 340831781 blocks … only 10000000 are allowed`.
**Fix:** save the deploy block in the deployment file, start there, and read in chunks of at most 10,000,000 blocks.
[[Questions/Q30 - Which network does the MS1 demo run on|Q30]] makes this matter.

### DBG-10 — CI formatting
The `node` job is already expected to be red, so this would hide behind it. **Fix:** add `contracts/snapshots/` to
`.prettierignore` (Foundry writes that file) and run prettier on the report.

### DBG-11 — the snapshot
**Repro:** a bare `forge test` changed `admit_first` from 116835 to 77747. I hit this myself, then restored the file with
the isolated run; all eight rows match the 2026-12-24 handoff.
**Fix:** set `FORGE_SNAPSHOT_EMIT=false` for ordinary runs. Tested: the file is then left alone.

### DBG-12, DBG-13
- **DBG-12:** when the on-chain record differs, the page shows the mismatch **and** "not recorded on chain yet". Show the second
  only when `record === "absent"`.
- **DBG-13:** `m3:attest submit` after a chain restart, and `--dir` with no value, both print a stack trace. The comment in
  `book.mjs` about converting CRLF describes code that does not exist.

## 3. Tests that do not guard what they claim

30 single-line changes were made to production code; the default suite caught 16. **All ten in `AssetRegistry`, `AssetLiveModule`
and `CustodianAttestationSource` were caught.** These 14 were not:

| Changed | Not caught | Needed |
|---|---|---|
| `Token` | removing the `created`, `destroyed` or `transferred` call to compliance (each) | A recording module asserting each hook and its arguments. Harmless today; a later holding-limit module would silently miscount |
| `Token` | recovery overwrites the new wallet's frozen amount instead of adding to it | Recovery into a wallet that already has frozen tokens |
| `DeployM3` | removing the check that the submitter is not an agent of the asset registry, or of the identity registry; removing `owner.token` | Extend `test_WiringCheckCatchesMergedRoles` (AC-T5.2-2 names all three contracts) |
| `OnboardAsset` | removing the admitted `seq` or `valuationTs` comparison before mint | Extend `test_OnboardRefusesToMintOnUnsignedAdmission` |
| `OwnerBatch` | wrong signature order, wrong operation byte, wrong call type, removing the zero-value guard | The fork test catches the first three, but **CI never sets `M3_FORK_RPC_URL`**, so it always skips there. Add offline tests for `sortSignatures`, `batchData` and `parseCalls` |
| `IdentityRegistry` | removing the claim issuer/topic comparison | Low: the issuer's own signature check still applies |

**Invariant strength.** 220 of 257 measured runs set the downward-attestation flag, after 2.3 successful mints on average. From then
on `invariant_supplyLeReserveWithoutDownwardAttestation` checks nothing. The handler's `setSubmitter` is also fuzzed and
always reverts, wasting one call in eight. **Fix:** pass the submitter in the constructor, and bound most mints to the
remaining reserve.

## 4. Questions for 🧭 Researcher (behaviour, not guessed)

- **ASK-1** `m3:attest submit` and `admit` send **by default**; `m3:onboard` sends only with `--broadcast`. Both list `--broadcast` in
  their usage. Should `m3:attest` also be a dry run unless `--broadcast` is given? *I suggest yes.*
- **ASK-2** `recoveryAddress(alice, alice, id)` succeeds when Alice's wallet is a management key of her identity. Her tokens stay, but her
  identity record is **deleted**, so she can no longer receive. T3 spec §5 does not name this case. Refuse it? *I suggest yes, with a named error.*
- **ASK-3** A slip is marked `void`, then the submitter posts the file they already hold. The book says void, the chain says
  accepted, and `book` reports `IN_STEP`. T8 §6 has no row for this. Should it stop as an incident?

**An answer to the Coder's T6.1a ASK (2026-12-24):** "LIVE, nothing minted, valuation stale" is no longer a dead end. Tested:
sign seq 2 → `m3:attest submit` → `m3:attest admit` → `m3:onboard` with the seq 2 file → `MINTED`, 999.9 g. Only the
message needs to change, to name those commands. 🧭 Please confirm.

## 5. Failing tests to add with the fixes

`contracts/test/registry/IdentityRegistry.t.sol` (DBG-07):
```solidity
contract ShortReturn {
    fallback() external { assembly { mstore(0, 1) return(0, 32) } }
}

function test_IdentityWithoutCodeIsUnverifiedNotRevert() public {
    vm.prank(irAgent);
    ir.registerIdentity(alice, IIdentity(makeAddr("not-a-contract")), 586);
    assertFalse(ir.isVerified(alice));
}

function test_MalformedIdentityIsUnverifiedNotRevert() public {
    IIdentity bad = IIdentity(address(new ShortReturn()));
    vm.prank(irAgent);
    ir.registerIdentity(alice, bad, 586);
    assertFalse(ir.isVerified(alice));
}
```
`contracts/test/tokens/Token.t.sol` (ASK-2, if refused): after `recoveryAddress(alice, alice, id)`, either the call reverted
or `ir.contains(alice)` is still true. It is false today.

`apps/ops-console/src/__tests__/onboarding.test.tsx` (DBG-08): connect with an injected provider whose
`eth_getTransactionReceipt` returns `status: "0x0"`; `chain.admit(…)` must reject. (DBG-12): with `sourceSeq: 1n,
sourceReserve: 1n`, `queryByText(/not recorded on chain yet/)` must be null.

## 6. Not tested
Public testnet transactions, real wallets, the console clicked through in a browser, CI on GitHub (needs a push), and onboarding through
the Safe.

## 7. Re-check of the fixes (2026-12-25 13:34 PKT)
The working folder on top of `8ce4f4c`, uncommitted. Reproductions were repeated on private local chains.

| ID | Result | Evidence |
|---|---|---|
| DBG-01 | ✅ fixed | read-only book → `BookWriteFailed`, no envelope; blocked envelope path → seq 3 used up, next is 4 |
| DBG-02 | ✅ fixed | posted seq 2 → `CannotVoidSlip`, exit 4 |
| DBG-03 | ✅ fixed | `--dryrun`, `--dry_run`, `--dry-run=true` refused, exit 1; chain unchanged |
| DBG-04 | 🟠 **one case left** | dropped transactions 3, 4, 5 are now reported correctly; see below |
| DBG-05 | ✅ fixed, no test | dry `run()`, dry `smoke()` and a dry run without the owner key left the file's hash unchanged |
| DBG-06 | ✅ fixed, no test | dry run wrote no `owner-calls.json` |
| DBG-07 | ✅ fixed | both new tests pass; ABIs and gas snapshot match |
| DBG-08 | ✅ fixed | new test fails without the fix |
| DBG-09 | ✅ fixed, see DBG-14 | rebuild worked locally; the range is split. Not run on the public network |
| DBG-10 to DBG-12 | ✅ fixed | prettier clean on the touched files; script excludes the gas test; DBG-12 test fails without the fix |
| DBG-13 | ✅ fixed, see DBG-15 | `MissingFlagValue`, `DeploymentNotOnChain`; comment corrected |

**DBG-04, remaining case.** Mining switched off, real forge, `--broadcast`, run stopped after 200 s: it printed "Nothing was sent".
The `register` transaction was waiting; after mining, `stateOf` was 1. `run.mjs` counts only `receipts`, but forge's
`run-latest.json` had the hash in `transactions[0].hash` and in `pending`, with `receipts: []`. **Fix:** treat every transaction
with a hash as sent, and list those without a receipt as "sent, not confirmed". **Test:** a fake forge writing one hash and
`receipts: []` → the output must not say "Nothing was sent".

**New, low:**
- **DBG-14** `contracts/script/DeployM3.s.sol:413` → `vm.serializeUint(k, "deployBlock", block.number);`. On Arbitrum `block.number` is the
  Ethereum block: a script against Arbitrum Sepolia read 12,408,541 while `eth_blockNumber` was 340,840,325. Nothing is missed, because the
  search starts too early, but it takes about 33 requests instead of 1. Record the network's own block number.
- **DBG-15** `m3:attest submit` with the RPC down prints a raw `TypeError: fetch failed` stack trace.

**Test gaps:** removing the DBG-05 and DBG-06 guards leaves all 41 DeployM3 and OnboardAsset tests green. Removing the DBG-01, 02, 03, 04, 08
and 12 fixes fails their tests. The hook, frozen-amount and OwnerBatch mutants of §3 still have no new tests.

**Ruled today, not built yet:** Q33 (`m3:attest submit` still sends without `--broadcast`), Q34 (no `RecoverySameWallet` in `Token.sol`),
Q35 (sign → void → submit → `book` still says `IN_STEP`, and the next slip signs).

**Suites:** contracts 318 passed, 1 skipped (gas check included) · ms1 invariants 4 of 4 at 10,000 runs · onboarding 23 · custodian 12 ·
console 26 · `forge fmt`, console typecheck, ABI check clean.

## 8. Re-check of work order batches 1 to 4 (2026-12-26 23:23 PKT)
The working folder on top of `8ce4f4c`, uncommitted. **All 15 tasks pass.** DBG-04, 14 and 15 are closed, and Q33 to Q35 are built.

| Task | Result | Evidence (private local chains) |
|---|---|---|
| 1 DBG-04 | ✅ | mining off, real forge: `register` listed as "(sent, not confirmed)"; after mining, the re-run ended `MINTED` |
| 2 DBG-14 | ✅ locally | chain at block 100: file says 100, first transaction in 101. **Not checked on an Arbitrum Sepolia fork** (T5.3b) |
| 3 DBG-15 | ✅ | closed port: `RpcUnreachable`, exit 5, key in the URL not printed (`sign`, `book`, `attest submit`) |
| 4 Q33 | ✅ | without the flag no block is made; with it, sent in 4 s; both flags together are refused |
| 5 Q34 | ✅ | `RecoverySameWallet`; ABIs and gas snapshot match |
| 6 Q35 | ✅ | sign → void → post → `book` and `sign` exit 4; `ack` needs a reason; then seq 2 signs |
| 7 message | ✅ | same sentence in Solidity and TypeScript, one shared test vector |
| 8 slip book | ✅ | 12 overlapping real `sign` commands: 8 different numbers, 4 late starters refused, book readable |
| 9 to 15 | ✅ | 19 guarded lines removed or changed one at a time in scratch copies: 19 caught |

Dry `run()`, dry `smoke()` and a dry `OnboardAsset` were also run with real forge: no deployment file was written.

**Suites:** contracts 328 passed, 1 skipped (fork test) · gas check, `forge fmt`, ABIs pass · custodian 23 · onboarding 24 · console 26 and typecheck ·
types 37 · ms1 invariants 4 of 4 at 10,000 runs and 500,000 calls. `pnpm format:check` fails on 12 files, none part of these tasks.

**New, all low; none blocks closing:**
- **DBG-16** `scripts/onboard/run.mjs`: with the RPC down, `m3:onboard` prints a raw `RpcTransportError` stack trace, exit 1. Task 3 named only the custodian tools.
  Fix: catch it like the other named errors.
- **DBG-17** `OnboardAsset.t.sol`, `test_DryRunWritesNoOwnerCall`: once it fails, its leftover `test-onboard-dry-run.owner-calls.json` makes it fail on every later run, even
  with correct code. Fix: remove the old file at the start. Leftover `test-*.json` files are also not ignored by git.
- **DBG-18** `DeployM3.t.sol` (older than these tasks): `script.run()` in the tests writes the real `contracts/deployments/31337.json`, so running the tests after a local deployment
  replaces its addresses. Fix: use the new `DeployM3Harness` everywhere. Until then, deploy again after running the tests.

**Coder's ASK on the invariant flag:** recommended **yes**. With `ghostDownwardAttestation = reserve < supplyBefore` on each admit, all three invariants passed
1,000 runs and 50,000 calls in a scratch copy. The rule is still sound, because after a covering attestation supply is within reserve again. The 🧭 Researcher rules.

**Not tested:** public network, Arbitrum Sepolia fork, browser click-through, GitHub CI.

## 9. Re-check of DBG-16 to DBG-18 and the invariant flag (2026-12-27 00:04 PKT)
The working folder on top of `8ce4f4c`, uncommitted. **All four pass. No Debugger defect (DBG-01 to DBG-18) is open.**

| Item | Result | Evidence |
|---|---|---|
| DBG-16 | ✅ closed | closed port with a user, password and key in the URL: `RpcUnreachable`, exit 7, "Nothing was sent", no secret printed |
| DBG-17 | ✅ closed | leftover file planted: the test passes and cleans up; `test-*.json` is ignored by git |
| DBG-18 | ✅ closed | a marker file at `31337.json` was unchanged after all 47 deploy and onboarding tests; the real file kept its time and hash |
| Invariant flag | ✅ closed | putting the old line back makes `test_HandlerNonVacuity` fail |

**Suites:** contracts 328 passed, 1 skipped (fork), run in parts · gas check 8, `forge fmt`, ABIs pass · custodian 23 · onboarding 26 · console 26 · ms1 invariants 4 of 4 at
10,000 runs and 500,000 calls. **Not tested:** public network, Arbitrum Sepolia fork, browser click-through, GitHub CI.

## 10. Screens: work order tasks 19b, 20, 20b and 21 (2026-12-27 13:57 PKT)
Commit `7e9948f`, clean clone outside this folder. Real Chrome, one isolated browser per person, real mouse and key events, two local anvil chains (31337). No public network. No code changed.

**What passed**

| Check | Result |
|---|---|
| Approval (S4) | investor, officer, agent by links only; `isVerified` true on chain; the investor's page follows by itself |
| Forged links | 8 kinds, opened as investor and as agent: another signer, one changed digit, another wallet, another identity, another chain, cut off, script in the country, address with no contract. None gave a button. The last was confirmed as agent only |
| Tampered slips | reserve, slip number, time, signature, chain, lot, extra field, no signature, not JSON: each refused, "Next" off. A bad slip loaded after a good one also turns "Next" off |
| Wrong roles | owner, officer, investor and a stranger refused on the lot and freeze pages; owner and submitter refused on approval. The submitter cannot register, admit, mint or freeze; the agent cannot submit |
| Submitter records something else than the slip | agent sees "reserve differs. Do not continue", Admit off |
| Freeze (S3) | FROZEN confirmed with `cast`; needs a reason; "Go back" sends nothing |
| Registry (S6) | equals the chain for PENDING, LIVE, minted, FROZEN and stale; says so when the node is lost |
| Keyboard only | approval, onboarding to 999.9 g and freeze done with keys alone; every stop has a visible mark; Tab stays inside a preview |
| 20b | genuine slip accepted and tampered slip refused in the production build and on the dev server |
| Widths, motion | no sideways scroll at 375 and 1440 px; a LIVE bar moves, and is still with reduced motion |
| Suites | ui 74, console 68, registry 15 passed; pq-core and types exit 0; both builds pass |

**Defects**

- **DBG-19 (medium, needs a ruling).** One approval can put a second, unchecked wallet on the list. The officer's signature covers the identity, not the wallet. Steps: approved investor A calls
  `addKey` on their own identity for wallet B, then sends the agent a link with wallet B and A's identity. The agent's page shows "Register the investor" with no warning. **Result on chain: `isVerified(B)` is true;
  the officer never saw B.** It needs A's cooperation and the agent's click. `apps/ops-console/src/ui/ApprovePage.tsx:162` → `{request && s && !s.ownedByWallet ? (` passes, because B now holds a key.
- **DBG-20 (low).** `apps/gold-registry/src/App.tsx:89` → `const fromHash = () => decodeURIComponent(location.hash.slice(1));`. An address ending in `#%` leaves the public page blank (`URIError: URI malformed`).
  Fix: catch it and show the default lot.
- **DBG-21 (low).** `apps/ops-console/src/onboarding/send.ts:28` → `return describeRevert(e instanceof ChainRevert ? e.revert : undefined, now);`. With the node lost, "Freeze it now" says "The chain refused this step for an
  unexpected reason", but the chain was never reached. In an emergency the agent is told the wrong thing. Fix: a separate sentence for a lost connection, saying whether anything was sent.
- **DBG-22 (low).** `apps/ops-console/src/ui/Connect.tsx:32` → `setError(e instanceof Error ? e.message : String(e));`. A wrong RPC address shows raw library text, with the whole address, any key in it, and `Version: 2.21.0`.
  Same fault as DBG-16. Fix: a plain sentence with the address redacted.
- **DBG-23 (low).** `AdmitStep.tsx` and `MintStep.tsx` never read `snap.isError`. With the node lost for 14 s, the Admit step still showed LIVE and no warning. The freeze and registry pages have one. Fix: the same warning.
- **DBG-24 (low).** `packages/ui/src/dialog.tsx:29` → `return () => d?.close();`. After Escape or "Go back" the focus is on nothing, though the comment above promises to return it; a keyboard user starts again at the top.
  The same happens after each step change. Fix: remember the opening button and focus it; on a new step, focus its heading.
- **DBG-25 (low).** While a transaction waits to be mined, the page shows only a greyed button: no "sent", no transaction number. With mining stopped it stayed so for 200 s. Fix: show the hash as soon as it is sent.

**Criterion not met as written: AC-T6.4-7** ("Every sending or signing button shows a preview first"). `AdmitStep.tsx:288` → `onClick={() => onRegister(hash)}` sends at once. The page does show every field and needs a tick.
Either add the preview or change the criterion.

**Not tested:** MetaMask or any real wallet; Arbitrum Sepolia, real or forked; explorer links; the "next block" wait; a screen reader. Once, the "I have checked these details" box had the focus while outside the visible area; not confirmed.

## 11. Work order tasks 21a and 21b (2026-12-27 15:25 PKT)
Real Chrome on private chains with ids 31337 and 421614, holding Safe's real 1.4.1 code. A stand-in browser wallet signed. Nothing was sent to a public network. Fahad allowed the Debugger to fix what it found here.

**DBG-19 to DBG-25 and the Register preview: closed.** Ten changed approval links leave the agent no button, the DBG-19 second wallet included; that wallet stays unverified. The page warns about 14 seconds after the chain is lost.

**Deploy screen:** 13 transactions and 2 signatures give 32 of 32 checks. The script's own `verifyWiring` accepts the result on both chain ids. Reopening after each step, a refusal, a lost answer, another network, a foreign signature and a second tab never deployed anything twice.

| # | Defect | Fix |
|---|---|---|
| **DBG-26** | The wallet sent a transaction, then lost its network; the page said "Nothing was sent". Connecting could show the wallet's raw text | `ui/DeployPage.tsx`, `sentence`: says it looks up what happened first |
| **DBG-27** | "Every page now uses this deployment" was false: a new addresses file was not seen until the servers were restarted | `deploy/helper.ts` and `gold-registry/vite.config.ts` watch `contracts/deployments`; the sentence says to load open pages again |
| **DBG-28** | A second tab that fell behind did nothing when pressed, without a word | reads the saved progress first |
| **DBG-29** | An open page went on deploying to a practice chain that had been wiped | `deploy/chain.ts`, `ready`: looks for the newest step; practice only |
| **DBG-30** | "Start again" put the default lot and token names back; the token name is permanent once deployed | keeps what was typed |
| **DBG-31** | Said the wallet was waiting when the network was | the sentence follows the state |
| **DBG-32** | AC-20 was not met in the console: a wrong address checksum was not named | `ui/AssetStep.tsx`, provider wallet and token |

Each has a test that failed first, all in `apps/ops-console/src/__tests__/`.

**Suites:** console 145, ui 95, registry 16, types, onboarding 27, custodian 23, contracts 334 passed and 1 skipped, gas 8; build, typecheck and lint pass. The contract suites ran before the fixes, which change no contract.

**Not tested:** a real MetaMask; Arbitrum Sepolia, real or forked; a screen reader. DBG-27's registry fix has no automatic test, only the Chrome check.

Up: [[Tasks/T7 - Acceptance & MS1 Readiness]] · Thread: [[Threads/Thread - T7 Acceptance & MS1 Readiness]]
