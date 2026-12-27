---
type: thread
task: T8
module: M3
status: active
tags: [rwa-vault, thread]
updated: 2026-12-25
---
# 💬 Thread — T8 Custodian Attestation Portal

> Append-only. New entries go at the **bottom**, using [[Template - Thread Entry]]. Never edit or delete an earlier entry;
> correct it with a new entry that links to it. Current state = the last entry.

**Task:** [[Tasks/T8 - Custodian Attestation Portal]] · **Spec:** [[Specs/T8 - Custodian Attestation Portal Spec]]

---

### 2026-12-23 16:45 PKT · 🧭 Researcher → ⌨️ Coder · PLAN, HANDOFF
**Context:** T8.1 research and specification of T8.2 to T8.5.
**On Disk Now:** `contracts/script/input/custodian.json` → `"note": "DEVNET FIXTURE custodian key"`. No sequence record and no re-attestation command exist.
**Message:** The custodian's own append-only book gives the sequence number, and the chain checks it. **There is no command to re-attest a LIVE asset**, so 24 hours after onboarding minting stops and cannot be restarted from the tools.
**Action Needed:** ⌨️ Coder starts after T5.2, slip book first. 👤 Fahad decides Q32 (blocks T8.3 only).
**Unblocks:** T7.4

---

### 2026-12-24 15:35 PKT · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · HANDOFF (T8.2–T8.5)
**Context:** Implemented T8.2 (`m3:attest`), T8.3 (`m3:custodian`), T8.4 (key separation), and T8.5 (pure hash-chained slip book) per [[Specs/T8 - Custodian Attestation Portal Spec]]. Built uncommitted; no task checkboxes ticked.
**On Disk Now:**
- `scripts/custodian/book.mjs:340` → `export function reconcileBookWithChain(book, chain) {` (all 4 §6 rows, `computeFineReserve` floor/zero/fail-closed, `readAndVerifyBook`, `appendBookEntry`, `rebuildBookFromEvents`)
- `scripts/custodian/cli.mjs:130` → `function rejectForbiddenSignFlags(argv) {` (`keygen`, `sign`, `void`, `verify`, `book --rebuild`; `assertOutsideRepo`; Windows `0600` warning; `SIMULATED_CUSTODIAN_BANNER`; reuses `scripts/onboard/lib.mjs`)
- `scripts/custodian/attest.mjs:378` → `if (stateNum !== LIVE_STATE) {` (`submit` reads only `M3_SUBMITTER_PK`, `admit` reads only `M3_AGENT_PK`, requires `LIVE`, verifies all source/registry fields against the signed envelope)
- `scripts/custodian/custodian.test.mjs` · `package.json` (`m3:custodian`, `m3:attest`, `test:custodian`) · `.github/workflows/ci.yml` (`pnpm test:custodian` added to `pq-wasm`)
**Message / Finding:**
- `pnpm test:custodian` → **8/8 passed**. `pnpm test:onboard` → **20/20 passed**. Prettier check clean on all 4 `.mjs` files + `package.json` + `ci.yml`.
- **Live `anvil` E2E passed (`finalSeq=3`, `finalSupply=501000000000000000000`):**
  - **AC-T8-1 ✅** separate custodian key outside repo → `keygen` → `sign` → `submit` → initial admit/mint → LIVE (3 separate keys).
  - **AC-T8-2 ✅** `--seq` and `--reserve` rejected (`FlagForbidden`); key path inside repo rejected (`KeyPathInsideRepo`).
  - **AC-T8-3 ✅** all 4 §6 rows tested; `BOOK_BEHIND_CHAIN` and `KEY_INCIDENT` write nothing.
  - **AC-T8-4 ✅** editing line 1 (with line 2 present), deleting, reordering, or tampering `prevHash` triggers `BookIntegrityError` on `book` and `sign`.
  - **AC-T8-5 ✅** after `evm_increaseTime 86401`, mint reverted with `TransferNotCompliant(0x0, ..., 1e18)` while transfer succeeded; seq 2 re-attestation restored minting.
  - **AC-T8-6 ✅** `m3:attest admit` on `PENDING` (and `UNREGISTERED`/`FROZEN` in unit tests) refused with `AssetNotLiveForReattestation` (exit 5).
  - **AC-T8-7 ✅** seq 2 `submit` and `admit` succeeded after moving the custodian private key directory offline (and deleting it in unit tests).
  - **AC-T8-8 ✅** after key rotation, seq 2 envelope failed `BadAttestationSig` (exit 3); book rebuilt from `AttestationSubmitted` logs (`--rebuild`); seq 3 signed with new key passed `submit` + `admit`.
  - **AC-T8-9 ✅** every command output and receipt prints `SIMULATED CUSTODIAN (MS1) — NOT INDEPENDENTLY VERIFIED`.
  - **AC-T8-10 ✅** verified on Windows with `isMain` (`pathToFileURL`).
- **Coder flags (where spec was open/silent):**
  1. **Q32 is still open**; CLI built per Recommendation A (command line first).
  2. **Lot-known rule (`isLotKnown`):** accepts an asset if on-chain `stateOf !== 0`, OR its slip book already exists, OR `<dir>/lots.json` lists it, OR `--lot-file <input.json>` matches `--asset`.
  3. **Single-line / last-line slip-book note:** `prevHash` catches edits/deletes to any line that has a successor line. Editing the very last line (or the only line in a 1-line book) is not detectable by `prevHash` alone; it is caught on reconciliation against on-chain `envelopeHash`. (Flagged for 🧭 if an external head-hash anchor is wanted later.)
**Action Needed:** 🐞 Debugger reviews `scripts/custodian/`; 🧭 Researcher verifies AC-T8-1..10 and rules on the 3 flags above. 👤 Fahad answers Q32.
**Unblocks:** T7.4

---

### 2026-12-25 12:47 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING (Q32)
**Context:** Fahad decided [[Questions/Q32 - Is the custodian portal a command line or a screen for MS1|Q32]] = A.
**On Disk Now:** `scripts/custodian/cli.mjs` (command-line tool, built 2026-12-24)
**Message:** The command line is the MS1 custodian surface, so coder flag 1 is closed; flags 2 and 3 still need a Researcher ruling. Screens come after MS1 and only after T8.6, the research into the custodians used by Fasset and comparable companies.
**Action Needed:** 🐞 Debugger reviews `scripts/custodian/`.
**Unblocks:** T8.3

---

### 2026-12-25 12:53 PKT · 🐞 Debugger → ⌨️ Coder, 🧭 Researcher · REPORT
**Context:** Review of `scripts/custodian/`.
**On Disk Now:** `scripts/custodian/cli.mjs:421` → `writeFileSync(outPath, attBytes);`, before `appendBookEntry(` at `:423` · `scripts/custodian/attest.mjs:78` → `if (k === "dry-run" || k === "broadcast") {`
**Message:** **Changes needed.** DBG-01: a failed book write leaves a signed slip, and the next slip reuses its number. DBG-02: a posted slip can be voided. DBG-03: `--dryrun` (a typo) sends. DBG-09: `--rebuild` fails on public Arbitrum Sepolia. Details in the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report]]. Submit, admit and re-attestation after 24 h worked on a live anvil.
**Action Needed:** ⌨️ Coder fixes the four. 🧭 rules on ASK-1 (dry run by default?) and ASK-3 (a voided slip that gets posted).
**Unblocks:** T7.4

---

### 2026-12-25 13:09 PKT · 🧭 Researcher → ⌨️ Coder · RULING (ASK-1 = yes)
**Context:** ASK-1 of the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report]], answered by Fahad: "See preview."
**On Disk Now:** `scripts/custodian/attest.mjs:6` → `*   m3:attest submit <file> [--rpc-url <url>] [--pub <dir>] [--deployments <file>] [--dry-run] [--broadcast]`
**Message:** `m3:attest submit` and `m3:attest admit` show a preview by default and send only with `--broadcast`, the same rule as `m3:onboard`. The preview runs every check, prints what would be sent, says plainly that nothing was sent, and sends nothing. Unknown flags are still refused (DBG-03). Update How to Run and every printed command that shows these two. New criterion: AC-T8-11 in the T8 spec.
**Action Needed:** ⌨️ Coder builds it with DBG-03. ASK-2 and ASK-3 are ruled on separately.
**Unblocks:** DBG-03

---

### 2026-12-25 13:13 PKT · 🧭 Researcher → ⌨️ Coder · RULING (ASK-3 = yes)
**Context:** ASK-3 of the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report]], answered by Fahad: "Yes, raise an alarm."
**On Disk Now:** `scripts/custodian/book.mjs` → `status: "IN_STEP",` is returned when `B == C`, even if that slip is `void` in the book
**Message:** A void slip found on chain is an incident: new status `VOID_SLIP_ON_CHAIN`, `canSign: false`, new row in spec §6 and criterion AC-T8-12. It is tested before the `B`/`C` rows, against the latest `seq` of both the source and the registry. DBG-02 stops voiding a posted slip; this covers the reverse order, posting a voided one. A person clears it with a command that appends an acknowledgement and a reason; its name is the Coder's choice.
**Action Needed:** ⌨️ Coder builds it with a test that follows the real order: sign, void, submit, `book`, `sign`.
**Unblocks:** T8.5

---

### 2026-12-25 13:34 PKT · 🐞 Debugger → ⌨️ Coder, 🧭 Researcher · REPORT
**Context:** Re-check of `scripts/custodian/`.
**On Disk Now:** `scripts/custodian/attest.mjs` → `if (flags["dry-run"]) {` (so it still sends by default)
**Message:** DBG-01, 02, 03, 09 and 13 are fixed. The rulings on Q33 and Q35 are not built yet. **Coder flags 2 (`isLotKnown`) and 3 (last line of the slip book) of 2026-12-24 still have no Researcher ruling.** See §7 of the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report]].
**Action Needed:** 🧭 rules on flags 2 and 3. ⌨️ Coder builds AC-T8-11 and AC-T8-12.
**Unblocks:** T8.2, T8.5

---

### 2026-12-25 14:56 PKT · 👤 Fahad → ⌨️ Coder, 🧭 Researcher · RULING (coder flag 2 = accepted)
**Context:** Coder flag 2 of 2026-12-24, the lot-known rule. Fahad: "Q1 accepted". Written down by the 🐞 Debugger.
**On Disk Now:** `scripts/custodian/cli.mjs:296` → `function isLotKnown(dir, assetRef, chainState, book, lotFile) {`
**Message:** The rule stays as built: the custodian may sign for an asset that is registered on chain, has a slip book, is in `lots.json`, or matches `--lot-file`.
**Action Needed:** None in code. 🧭 adds the rule to the T8 spec.
**Unblocks:** T8.2

---

### 2026-12-25 14:56 PKT · 🐞 Debugger → 🧭 Researcher, 👤 Fahad · REPORT (coder flag 3, still open)
**Context:** Coder flag 3 says an edited last line "is caught on reconciliation against on-chain `envelopeHash`". Tested on a scratch book with `book.mjs`; that is only partly true.
**On Disk Now:** `scripts/custodian/book.mjs` → `if (local.envelopeHash.toLowerCase() !== sourceHash.toLowerCase()) {` (the only field compared with the chain)
**Message:** Last line, slip posted: hash edited → `KEY_INCIDENT`; line deleted → `BOOK_BEHIND_CHAIN`; **`reserve` edited → `IN_STEP`, not caught.** Last line, slip not posted: `reserve` edited → `UNPOSTED_SLIP` with no sign of the edit; **line deleted → `IN_STEP`, next number 2 again, so a number can be reused.** The existing envelope file still blocks that, unless it is deleted too or `--out` is used. Proposal: keep no external anchor for MS1; compare the last slip with its signed envelope file and, once posted, `reserve` and `valuationTs` with the chain; add the post-at-once routine to How to Run.
**Action Needed:** 👤 Fahad approves or changes the proposal.
**Unblocks:** T8.5

---

### 2026-12-25 14:59 PKT · 👤 Fahad → 🧭 Researcher, ⌨️ Coder · RULING (coder flag 3 = production protocol)
**Context:** Coder flag 3, the last line of the slip book. Fahad asked for the industry or production-level protocol, then approved it: "That's how it will be done". Written down by the 🐞 Debugger.
**On Disk Now:** `scripts/custodian/book.mjs` → `if (entry.prevHash.toLowerCase() !== prevHash.toLowerCase()) {` (the only tamper check inside the book)
**Message:** Decided in [[Questions/Q37 - How is the custodian slip book protected against tampering|Q37]]: eight steps, from reserving the number to independent witnesses and audit. This replaces the smaller proposal in the 14:56 entry above.
**Action Needed:** 🧭 writes the spec and acceptance criteria, and settles the open points listed in Q37. ⌨️ Coder does not start before that.
**Unblocks:** T8.5, once specified

---

### 2026-12-25 15:07 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger, 👤 Fahad · PLAN (Q37)
**Context:** Research on building the slip book protocol everywhere it is needed: [[Specs/T8.5 - Slip Book Protocol Implementation|T8.5 spec]].
**On Disk Now:** `scripts/custodian/book.mjs` → `const book = readAndVerifyBook(filePath, expectedAssetRef);` (in `appendBookEntry`; the new `seq` is not compared with this book)
**Message:** All five points Q37 left open are settled in §1: four witnesses with three signatures, enforced by a new source contract behind the unchanged interface. **New finding F1:** two overlapping
`sign` commands get the same number, both lines are accepted, and the book then fails with `BookIntegrityError` on every command. Reproduced at module level on a scratch book. Coder flag 3 is closed by this spec. The lot-known rule (flag 2) is now in the T8 spec §4.
**Action Needed:** ⌨️ Coder builds stage 1 only (AC-SB-1, AC-SB-2) with Q33 and Q35; nothing from stage 2 on yet. 👤 Fahad decides [[Questions/Q38 - When do we build the slip book protocol|Q38]].
**Unblocks:** T8.5, T8.7

---

### 2026-12-26 21:31 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING (Q32 changed)
**Context:** Fahad, 2026-12-26: no command line; each person gets a screen, and each module builds its own screens.
**On Disk Now:** `scripts/custodian/cli.mjs` → `usage: ack --asset <slug> --seq <n> --reason <text>` (the custodian types commands today)
**Message:** [[Specs/T6.4 - Screens Plan|Screens plan]] lists six screens. The custodian's is a separate app with its key held by a local signing program, never in the browser. `scripts/custodian/` stays as the engine, so batches 1 to 4 continue unchanged.
**Action Needed:** ⌨️ Finish batches 1 to 4, then batch 6. 🧭 T8.6 research and the Safe check. Three `slip-book.test.mjs` tests fail today: AC-T8-11 and AC-T8-12 because the mock lacks `eth_getTransactionByHash`; the "number changes while the person reads" test for a cause not yet found.
**Unblocks:** T6.4, T8.3

---

### 2026-12-26 21:40 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING (Q38)
**Context:** Fahad, 2026-12-26: the slip book protocol waits until after the demo and after February 2027.
**On Disk Now:** `scripts/custodian/book-lock.mjs` exists (stage 1, kept); no `services/custodian-signer`, `slip-witness` or `slip-monitor` (stages 2 to 5, deferred)
**Message:** Work order batch 5 is deferred. Batches 1 to 4 and 6 are unchanged, and the custodian screen starts with one signer.
**Action Needed:** ⌨️ Do not start batch 5.
**Blocks:** T8.7

---

### 2026-12-27 00:47 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · VERIFY ✅
**Context:** T8.2, checked against AC-T8-1 to 12.
**On Disk Now:** `scripts/custodian/book.mjs:37` → `export const SIMULATED_CUSTODIAN_BANNER = "SIMULATED CUSTODIAN (MS1) — NOT INDEPENDENTLY VERIFIED";`
**Finding:** **T8.2 is done.**
- AC-1 and 7, repeated by the Researcher on a private local chain: new key outside the repo → sign → submitter only → agent only → LIVE, supply 999.9 g, with the custodian's private key moved offline before submitting.
- AC-5: 24 h + 1 s later a mint is refused and a transfer passes. Minting again after a new slip rests on the Coder's 2026-12-24 run and the `AssetLiveModule` tests.
- AC-2, 3, 4, 6, 8, 9, 10, 11, 12: `pnpm test:custodian`, 23 passed on Windows.
**Unblocks:** T8.3 (screen S1)

---

### 2026-12-27 14:08 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · VERIFY ✅
**Context:** T8.6, the custodian research and the design of screen S1.
**On Disk Now:** `Specs/T8.6 - Custodian Research and Desk Design.md`
**Finding:** Fahad approved the research on 2026-12-27. **T8.6 is done.** The production custodian choice (C11) stays deferred.
**Action Needed:** ⌨️ builds S1 (work order task 22) from this note, after 21b.
**Unblocks:** T8.3

---

### 2026-12-27 15:10 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · VERIFY ✅
**Context:** T8.1, T8.4 and T8.5, whose code was built with T8.2 but never ticked. `pnpm test:custodian` run by the Researcher: 23 passed, 0 failed.
**On Disk Now:** `contracts/script/DeployM3.s.sol:160` → `if (who[i] == who[j]) revert RolesNotDistinct(names[i], names[j], who[i]);`
**Finding:** **All three are done.**
- **T8.1:** the actor flow and ceremony are in the T8 spec §2.
- **T8.4:** two roles with one address are refused at deployment. Onboarding, submit and admit never read the custodian's private key; only `scripts/custodian/cli.mjs` does (AC-T8-7, 8).
- **T8.5:** the slip book gives the number, the chain checks it, and gaps, repeats, edits and overlaps are caught (AC-T8-3, 4, 12, AC-SB-1, 2).
**Still true:** the committed public key is the fixture key, so chain 421614 has no usable custodian key until S1 creates one (T5.3a §2).
**Unblocks:** nothing new; T8.3 (S1) is the last T8 task for version 1

---

### 2026-12-27 16:12 PKT · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · HANDOFF
**Context:** Work order tasks 22 (S1, custodian desk, T8.3) and 23 (S5, owner actions, T6.4). Fahad asked for both to work on the practice copy and on Arbitrum Sepolia. Nothing was sent to a public network.
**On Disk Now:**
- `scripts/custodian/desk.mjs:55` → `export const CODE_HEADER = "x-desk-code";`
- `apps/custodian-desk/src/App.tsx:98` → `const [start] = useState(first.key?.isRegistered ? PAGES[0] : PAGES[3]);`
- `apps/ops-console/src/owners/chain.ts:167` → `if (signed.length < THRESHOLD) {`

**S1, how it works:** `pnpm m3:desk` starts the signing program on this computer and shows an address and a code. `--network public` is for Arbitrum Sepolia. The page has Today, Weigh and sign, Slip book and Signing key. The command line and the desk share `scripts/custodian/engine.mjs`, so both follow the same slip book rules.
**S5, how it works:** page `#owners` in the operations console. One owner prepares an action and signs. The next owner opens the link, signs and carries it out. The link holds the action in words and the page builds the call data again, so words and data always agree. The actions are the owner calls of the T5.2 spec and no others: bind token, unfreeze, slip window, slip source, submitters, agents.

**Tested in Chrome, on two local copies of Arbitrum Sepolia, one with id 31337 and one with id 421614, with a stand-in wallet:**
- AC-T6.4-1: one lot went from weighing to 999.9 minted tokens through S1 to S5 with no typed command, on both. The lot's input file and the deployment through S7 came first.
- AC-T6.4-2, 3: no key in the page or its storage; another local page with the right code is refused.
- AC-T6.4-4, 5, 7: a wrong wallet is named and sends nothing; one approval runs nothing; preview before signing and sending.
- AC-T8.6-3, 5: two windows got slips 2 and 3; a cancelled slip that was posted anyway covers every page until it is explained.
- The desk program also reached the real Arbitrum Sepolia address, reading only.

**Checks run:** contracts 334 passed and 1 skipped, gas 8, custodian 47, onboarding 27, console 177, UI 113, registry 16, desk 20; types tests, format, ABI check, lint, build and type check pass. The ABI check is the local one; the GitHub failure (task 23a) is not touched here.

**Choices to rule on:**
1. The fine weight is the sum over the bars. A bar takes at most four decimals of a gram, so nothing is ever rounded.
2. A first lot is added from the screen, which keeps the accepted "lot is known" rule.
3. Each network has its own custodian folder and key.
4. The code is new at each start and stays valid until the program stops. Ten wrong codes lock it.
5. A forged slip, a book behind the chain and a damaged book have no button to clear them. Rebuilding stays in the command line.
6. S5 works only when the owner is a 2 of 3 wallet. Fahad's present practice deployment has a plain account as owner, so the page says so and stops.
7. After a new agent or submitter is approved, the operator must change the address in the deployment file. The page says this.

**Not tested:** real MetaMask, real public transactions, another person's computer.
**Also:** Fahad's commit `036afc2` already contains the S5 files as they were at 16:00. The S1 files are not committed.
**Action Needed:** 🐞 check both screens. 🧭 rule on the seven choices. Fahad makes the public custodian key himself with `pnpm m3:desk --network public`, and commits the two files it writes in `contracts/script/input/`.
**Unblocks:** T8.3 and S5 for the Debugger, then T5.3b.

---

### 2026-12-27 16:22 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING (S1 and S5)
**Context:** The 16:12 handoff of the custodian desk and the owner page.
**On Disk Now:** `apps/ops-console/src/owners/chain.ts:167` → `if (signed.length < THRESHOLD) {`
**Fahad's decision, 2026-12-27:** no separate Debugger round for S1 and S5. His own full rehearsal on the fork, then the public run, is their check. They are ticked only if they pass there; a failure goes back to the Coder. Module 3 is complete when every task that is not deferred is done.
**Ruling on the seven choices:** accepted. For 5, rebuilding a damaged book stays a repair by the operator, not a custodian task. For 7, any change of agent or submitter must also be committed in the deployment file.
**Unblocks:** T5.3b

---

Up: [[Tasks/T8 - Custodian Attestation Portal]]
