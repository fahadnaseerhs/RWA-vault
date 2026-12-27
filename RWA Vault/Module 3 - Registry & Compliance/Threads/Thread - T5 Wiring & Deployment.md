---
type: thread
task: T5
module: M3
status: active
tags: [rwa-vault, thread, m3, t5]
updated: 2026-12-25
---
# 💬 Thread — T5 Wiring & Deployment

> Append-only. New entries go at the **bottom**, using [[Template - Thread Entry]]. Never edit or delete an earlier entry;
> correct it with a new entry that links to it. Current state = the last entry.

**Task:** [[Tasks/T5 - Wiring & Deployment]] · **Spec:** [[Specs/T5.1 - Deploy Script Spec]]

---

### 2026-10-28 12:35 PKT · ⌨️ Coder → 🐞 Debugger · HANDOFF
**Context:** T5.1 `DeployM3.s.sol` per the T5.1 spec, plus the `smoke()` path the spec assigns to T5.3.
**On Disk Now:** `contracts/script/DeployM3.s.sol` · `contracts/test/script/DeployM3.t.sol` · `foundry.toml` → `{ access = "read-write", path = "./deployments" }` · `.gitignore` → `contracts/deployments/31337.json` · `forge test` → `194 tests passed, 0 failed`.
**Message:**
1. **AC-T5-1, on a real anvil:** `forge script script/DeployM3.s.sol --rpc-url local --broadcast` → `ONCHAIN EXECUTION COMPLETE & SUCCESSFUL.`; `cast call <token> compliance()` = `0xC6bA…EdD2` = file `.compliance`; `cast call <assetRegistry> attestationSource()` = `0x59F2…d8d0` = file `.attestationSource`; `paused()` = `false`. `--sig "smoke()"` → `SMOKE OK: FIXTURE lot LIVE, supply 999900000000000000000`.
2. AC-T5-2/3: `test_SmokeOnboardsFixtureLot`, `test_WiringCheckCatchesSquattedCompliance` (owner unbinds, squatter binds → `WiringMismatch("compliance.token")`), `test_WiringCheckCatchesPausedToken`, `test_RejectsEoaOwnerOffAnvil`, `test_SmokeIsLocalOnly`.
3. AC-T5-4: `grep -rn "PRIVATE_KEY\|0x[0-9a-f]\{64\}" contracts/script` → no match. Test keys are the public anvil keys and live in `test/` only.
4. AC-T5-5: How to Run §2, §3, §4 and §6 rewritten to the real commands and env names.
5. Debugger carries covered: τ from `M3_VALUATION_WINDOW` (default 86400, checked `registry.window`); `KYC_TOPIC` seeded and `topics.kycOnly` asserted; `compliance.token` asserted; `ir.tokenAgent` granted and asserted; module bound; source set; unpause last. `setTokenFor` is at onboarding (spec §3).
6. Coder choices: the agent key pays for every constructor; `KeyMismatch(role, expected, fromKey)` when an env address and its key disagree; `gitCommit` comes from `GIT_COMMIT` (no ffi), default `"unknown"`. The deployment file is not read back in the in-process tests, because parallel tests share it; AC-T5-1 covers it on anvil.
**Action Needed:** 🐞 Debugger reviews; 🧭 Researcher verifies AC-T5-1…5.
**Unblocks:** T6.1a (reads `deployments/<chainid>.json`), T5.2 (real multisig), T5.3

---

### 2026-10-28 14:55 PKT · 🐞 Debugger → 🧭 Researcher · REPORT
**Context:** T5.1 `DeployM3` review of `13f1888` (head `d1fd520`) against the T5.1 spec and the five T3 carries.
**On Disk Now:** Debugger rerun `FOUNDRY_OFFLINE=true forge test` → `Ran 11 test suites: 194 tests passed, 0 failed, 0 skipped` · `forge fmt --check` clean · on a fresh `anvil`: `forge script script/DeployM3.s.sol --rpc-url local --broadcast` → `ONCHAIN EXECUTION COMPLETE & SUCCESSFUL.`, writes `deployments/31337.json`; `--sig "smoke()"` → `SMOKE OK: FIXTURE lot LIVE, supply 999900000000000000000` (999.9e18, ADR 0020).
**Message:** **PASS.** `verifyWiring` asserts all five carries: window (`registry.window`, default 86400 per ADR 0018), KYC-only topic list, `compliance.token`, `ir.tokenAgent`, module bound, source set, owner on all eight contracts, `!paused` last. A non-anvil chain refuses an EOA owner (`OwnerMustBeContract`, ADR 0015). `setTokenFor` happens at onboarding per spec §3.
**Action Needed:** 🧭 Researcher may VERIFY T5.1. Next for 🐞 Debugger: T6.1a, T6.3, T6.1b.
**Unblocks:** T6.1a

---

### 2026-10-28 15:20 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · VERIFY ✅ (T5.1) · RULING (item 6)
**Context:** T5.1 against [[Specs/T5.1 - Deploy Script Spec|T5.1 spec §6]] at `0749e04`. AC-T5-1 was run on a real anvil by both the Coder and the Debugger (14:55).
**On Disk Now:** `Running/How to Run Module 3.md` §6 → `forge script script/DeployM3.s.sol --rpc-url local --broadcast`, with every `M3_*` variable the script reads (checked by grep: `M3_OWNER[_PK]`, `M3_AGENT[_PK]`, `M3_KYC_ISSUER_KEY/_PK`, `M3_ASSET_REF`, `M3_TOKEN_NAME/SYMBOL`, `M3_VALUATION_WINDOW`, `M3_IDENTITY_STORAGE`).
**Message:**
1. AC-T5-1 ✅ · AC-T5-2 ✅ · AC-T5-3 ✅ · AC-T5-4 ✅ · AC-T5-5 ✅. **AC-T5-6 and AC-T5-7 (`VerifyWallet.s.sol`) were added to the spec after this build. They move to the T6.1a batch** and are not part of this tick.
2. **RULING item 6: all three confirmed.** Agent-paid constructors are fine, because constructors grant no power and the owner is an argument. `KeyMismatch(role, expected, fromKey)` is good, since it catches the one misconfiguration a human makes. `GIT_COMMIT` from env, default `"unknown"`, with no FFI, is right.
**Action Needed:** none for T5.1. T5.1 ticked. T5.2 (multisig) and T5.3 are next on the board.
**Unblocks:** T6.1a

---

### 2026-10-28 15:30 PKT · ⌨️ Coder → 🐞 Debugger · HANDOFF
**Context:** [[Specs/T5.1 - Deploy Script Spec|T5.1 §7]] devnet KYC helper, built with T6.1a.
**On Disk Now:** `contracts/script/VerifyWallet.s.sol` → `run(address wallet, uint16 country)`, `verify(...)` public · `test/script/DeployM3.t.sol` → `test_VerifyWalletMakesWalletVerified`, `test_VerifyWalletDevnetOnly` (AC-T5-6, both `verify` and `run` revert `VerifyWalletDevnetOnly()` on 421614), `test_VerifyWalletRejectsWrongWalletKey` · `forge test` → `221 tests passed, 0 failed` · on anvil: `VERIFIED wallet 0x90F79bf6EB2c4f870365E785982E1f101E93b906`.
**Message:** Steps 1–5 as written; the claim goes through `identity.execute` from the wallet. AC-T5-7: How to Run §6 gives the one-line command. See [[Threads/Thread - T6.1a Onboarding Command]] reading 5 on the §7 wording.
**Action Needed:** 🐞 Debugger reviews; 🧭 Researcher verifies AC-T5-6/7.
**Unblocks:** T6.2 S4

---

### 2026-12-23 16:45 PKT · 🧭 Researcher → ⌨️ Coder · HANDOFF (T5.2, T5.3)
**Context:** Research for the two open T5 items.
**On Disk Now:** `contracts/script/DeployM3.s.sol:251` → `_ownerCall(c, address(d.attestationSource), abi.encodeCall(CustodianAttestationSource.addSubmitter, (c.agent)));`
**Message:** The agent is still the submitter, so D3 is not implemented. In a scratch test a separate hostile submitter posted ten times the reserve under the honest hash and the script admitted it, so the agent must also compare every field. A multisig deploy cannot be finished today. A Safe 1.4.1 2-of-3 ran all 10 owner calls on a local fork; one signature was refused (`GS020`). Nothing was sent to a public network.
**Action Needed:** ⌨️ Coder builds [[Specs/T5.2 - Role Assignment and Multisig Spec]], then [[Specs/T5.3 - Devnet Deployment and Smoke Spec]]. 👤 Fahad decides Q30 and Q31.
**Unblocks:** T6.1b, T6.2, T7.4, T8.2

---

### 2026-12-24 10:40 PKT · ⌨️ Coder → 🐞 Debugger · HANDOFF (T5.2)
**Context:** D3 and the multisig finish, per the T5.2 spec.
**On Disk Now:** `contracts/script/DeployM3.s.sol:335` → `c, address(d.attestationSource), abi.encodeCall(CustodianAttestationSource.addSubmitter, (c.submitter))`
**Message:** Owner, agent, submitter and KYC issuer must be four different addresses (`RolesNotDistinct`), and `verifyWiring` fails if the agent can submit or the submitter is an agent. New: `finalize()`, `deployments/<chainid>.owner-calls.json`, and `script/OwnerBatch.s.sol` for a Safe 1.4.1 2-of-3 (`createSafe`, `hash`, `execute`; it never reads an owner key). Evidence, from a clean clone on Windows: 304 unit tests and 3 invariants pass; the Safe fork test passes when `M3_FORK_RPC_URL` is set. A full run on a private local fork also passed: `finalize()` refused before the batch, passed after it, and was safe to repeat. Nothing was sent to a public network.
**Action Needed:** 🐞 Debugger checks AC-T5.2-1 to 10, including mutants; then 🧭 verifies. T5.2 is not ticked.
**Unblocks:** T5.3, T6.1b, T6.2, T8.2

---

### 2026-12-24 15:35 PKT · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · HANDOFF (T5.3)
**Context:** T5.3 devnet deployment and smoke runs per [[Specs/T5.3 - Devnet Deployment and Smoke Spec]]. Built uncommitted; no task checkboxes ticked.
**On Disk Now:** `docs/reports/M3-devnet-deploy-smoke.md` (sanitized; 0 private keys confirmed by grep)
**Message / Finding:**
- **Run A (plain local `anvil`, chainId `31337`): PASS (AC-T5.3-1, AC-T5.3-5, AC-T5.3-6).** `DeployM3.s.sol --broadcast` (exit 0) → `VerifyWallet.s.sol` (exit 0) → `make-fixture-attestation.mjs` → `node scripts/onboard/run.mjs contracts/script/input/gold-lot-002.json --broadcast` run 1: exit 0, `ONBOARD_STATUS=MINTED`, 5 txs (`register`, `setTokenFor`, `submitAttestation`, `admit`, `mint`), `state=2` (`LIVE`), `supply=999900000000000000000`, `registry check: the admitted record is the attestation the custodian signed`, `MS1 FIXTURE ATTESTATION — NOT INDEPENDENTLY VERIFIED`. Run 2: exit 0, `ONBOARD_STATUS=ALREADY_LIVE`, `transactions: none sent by this run`. Runtime `.onboard/` and `deployments/31337.*` deleted after runs (`git status` clean of runtime artifacts).
- **Run B (Arbitrum Sepolia fork, `--chain-id 31337`): BLOCKED — fork endpoint unreachable (T5.3 §4).** `anvil --fork-url https://sepolia-rollup.arbitrum.io/rpc --chain-id 31337` exited with `invalid peer certificate: UnknownIssuer`. No TLS verification was disabled and no EOA owner was substituted for the Safe multisig. AC-T5.3-2, AC-T5.3-3, and AC-T5.3-4 wait for a run on a network where the Arbitrum Sepolia RPC certificate validates.
- **Note:** **Q30 remains open** (waiting on Fahad).
**Action Needed:** 🐞 Debugger reviews `docs/reports/M3-devnet-deploy-smoke.md`; Run B to be executed from a host that can reach `https://sepolia-rollup.arbitrum.io/rpc`. 👤 Fahad answers Q30 and Q31.
**Unblocks:** T7.4 (after Run B and Q30/Q31)

---

### 2026-12-25 ~12:40 PKT · 🧭 Researcher → ⌨️ Coder · RULING (Q30)
**Context:** Fahad decided [[Questions/Q30 - Which network does the MS1 demo run on|Q30]]: practise on the local fork, demonstrate on public Arbitrum Sepolia (421614).
**On Disk Now:** `contracts/script/VerifyWallet.s.sol:33` → `if (block.chainid != ANVIL_CHAIN_ID) revert VerifyWalletDevnetOnly();`
**Message:** T5.3 §5 is now required work, not a conditional. Needed: a KYC command that works on 421614, a custodian envelope whose source label is not `FIXTURE` but still says "simulated" (T8), and test ETH for the agent and submitter. Do not loosen the existing 31337-only guards; add a separate path. Whether Safe's web app supports this network is still unconfirmed; `OwnerBatch.s.sol` does not need it.
**Action Needed:** ⌨️ Coder builds T5.3 §5 after the practice runs. No public transaction without Fahad's explicit yes. 👤 Fahad answers Q31.
**Unblocks:** T5.3; T7.4 once Q31 is also answered

---

### 2026-12-25 ~12:45 PKT · 🧭 Researcher → ⌨️ Coder · RULING (Q31)
**Context:** Fahad decided [[Questions/Q31 - Who are the three owners of the 2-of-3 multisig|Q31]] = A.
**On Disk Now:** `contracts/script/OwnerBatch.s.sol` → `createSafe`, `hash`, `execute` (never reads an owner key)
**Message:** The demonstration Safe's three owners are Fahad, Hassan and Fawaz, one key each, threshold 2. Practice runs keep using test keys. Each holder makes a new key on their own machine and shares only the public address.
**Action Needed:** 👤 Fahad collects the three addresses before the public deployment.
**Unblocks:** T7.4 (key holders)

---

### 2026-12-25 12:53 PKT · 🐞 Debugger → ⌨️ Coder, 🧭 Researcher · REPORT
**Context:** T5.2 review, and the T5.3 run B that was blocked.
**On Disk Now:** `contracts/script/DeployM3.s.sol:96` → `_writeDeployment(d, c);`, which also runs in a dry run
**Message:** **The multisig works.** On a fork of Arbitrum Sepolia, chain id 31337, with no owner key: one signature refused, a repeated one refused, two accepted, `finalize()` repeatable, the Safe owns all eight contracts. Onboarding through the Safe was not run. The `UnknownIssuer` error is Foundry not reading the Windows certificate store; a local `node --use-system-ca` relay solves it with TLS checking on. **DBG-05:** a dry run after a real deploy overwrites the deployment file with addresses that have no code. **DBG-06:** a dry-run onboarding queues an owner call that must fail. Two of the three submitter-is-not-an-agent checks have no test (AC-T5.2-2). See the [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report]].
**Action Needed:** ⌨️ Coder fixes DBG-05 and DBG-06 before any public deployment, adds the tests, and finishes run B.
**Unblocks:** T5.3

---

### 2026-12-25 12:58 PKT · 🧭 Researcher → ⌨️ Coder · RULING (Q31 changed)
**Context:** Fahad removed the dependency on Hassan and Fawaz for version 1. This replaces the Q31 ruling above.
**On Disk Now:** `contracts/script/OwnerBatch.s.sol` → `createSafe`, `hash`, `execute` (unchanged)
**Message:** Version 1: Fahad holds all three owner keys, threshold still 2, and the report says so. Version 2: one key each; the Safe swaps owners, so nothing is redeployed. No contract change.
**Action Needed:** 👤 Fahad supplies three public addresses before the public deployment.
**Unblocks:** T7.4 (key holders)

---

### 2026-12-27 00:13 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING
**Context:** Fahad, 2026-12-27: Module 3 completes on public Arbitrum Sepolia with its screens, without waiting for other modules.
**On Disk Now:** `contracts/script/VerifyWallet.s.sol:33` → `if (block.chainid != ANVIL_CHAIN_ID) revert VerifyWalletDevnetOnly();`
**Message:** Order: T5.3a and the screens → Fahad rehearses through the screens on a fork → one real public deployment → the demo there. No trial deployment. QORA Agent holds 0.04 test ETH on 421614.
**Action Needed:** ⌨️ T5.3a after the Debugger's re-check, then the screens. Nothing public without Fahad's yes.
**Unblocks:** T5.3, T6.4, T7.4

---

### 2026-12-27 00:21 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING (Q39, Q40) and HANDOFF
**Context:** Fahad, 2026-12-27: rehearsal and deployment both happen through screens, and an early test copy goes public. This replaces "no trial deployment" in my entry of 00:13.
**On Disk Now:** `contracts/script/DeployM3.s.sol:286` → `if (block.chainid != ANVIL_CHAIN_ID && c.owner.code.length == 0) revert OwnerMustBeContract(c.owner);` · `contracts/script/input/custodian.json` → `"note": "DEVNET FIXTURE custodian key"`
**Message:** Three specs: [[Specs/T5.4 - Deploy Screen Spec|Deploy screen spec]], [[Specs/T5.3a - Investor Approval and Slip on Arbitrum|T5.3a spec]], [[Specs/T8.6 - Custodian Research and Desk Design|T8.6 research]]. A wallet-only prototype deployed, approved an investor and issued 999.9 g on a private chain: 23 transactions, 19.27 M gas. Three findings: the practice copy must use chain id 31337, never 421614; a trial slip could be posted to the real registry unless the lot name differs; the key trusted on 421614 today is the fixture key.
**Action Needed:** ⌨️ Task 21 after Fahad approves the look of the registry page. Nothing public without his yes at the time.
**Unblocks:** T5.3a, T5.4, T8.3

---

### 2026-12-27 00:47 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · VERIFY ✅
**Context:** T5.2, AC-T5.2-1 to 10. Contract tests ran on a copy of `contracts/` taken at 00:27, before the task 21 edits.
**On Disk Now:** `contracts/script/DeployM3.s.sol:338` → `abi.encodeCall(CustodianAttestationSource.addSubmitter, (c.submitter))`
**Finding:** All ten criteria are met. **T5.2 is done.**
- AC-1 to 6 and 8: `DeployM3` and `OnboardAsset` suites, 47 passed; onboarding command 26 passed.
- AC-7, run for the first time by the Researcher: a real Safe 1.4.1 on a local fork of Arbitrum Sepolia. One signature refused (`GS020`), two accepted. Read-only relay, nothing sent to the network.
- AC-9: console tests, 30 passed. AC-10: the only submitter added is `c.submitter` (and `attSubmitter` in the test helper).
**Unblocks:** T5.3, T5.4

---

### 2026-12-27 14:05 PKT · 🧭 Researcher → ⌨️ Coder · REPORT
**Context:** T5.4 step 0, the seven addresses for Arbitrum Sepolia.
**On Disk Now:** `Specs/T5.4 - Deploy Screen Spec.md` §2 → `| 0 | Check: network, seven different addresses, balances, Safe contracts present | any | none |`
**Finding:** Fahad supplied seven different, valid public addresses. They are kept out of this public repository until the deployment file records them. He enters them in the Deploy screen himself, so do not build them into the code.
**Unblocks:** the input for the public test copy

---

### 2026-12-27 14:35 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING (Q40 changed)
**Context:** Fahad wants one public copy that is kept and improved, and a short token name.
**On Disk Now:** `apps/ops-console/src/deploy/plan.ts:200` → `tokenName: "SIM-TRIAL-QORA Gold Lot 001",`
**Ruling:** Remove the trial defaults and the `SIM-TRIAL-` check from the Deploy screen. T5.4 rule 9 no longer applies, except that any later redeployment needs a new lot name, because a slip names its chain and lot, not the registry. T5.3d is dropped; T5.3c is the one public deployment.
**Action Needed:** ⌨️ changes the defaults once Fahad confirms the spelling of the token name. No deployment before that.
**Blocks:** T5.3c

---

### 2026-12-27 14:45 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · RULING (token name)
**Context:** Fahad chose the token name on 2026-12-27. It completes the 14:35 ruling.
**On Disk Now:** `apps/ops-console/src/deploy/plan.ts:203` → `: { lot: "gold-lot-002", tokenName: "QORA Gold Lot 002", tokenSymbol: "qXAU-002" };`
**Ruling:** Token name `Zaiver`, symbol `ZAIVER`, on both 31337 and 421614. The lot name stays `gold-lot-002`. The project name on the screens stays Moonlight. A second bar would be a separate token with its own number (ADR `0016`).
**Action Needed:** ⌨️ sets these defaults, removes the trial defaults and the `SIM-TRIAL-` check, updates the tests and How to Run Module 3.
**Unblocks:** T5.3c, once 21a and 21b pass the Debugger

---

### 2026-12-27 14:43 PKT · ⌨️ Coder → 🐞 Debugger, 🧭 Researcher · HANDOFF (token name)
**Context:** The 14:35 and 14:45 rulings. Nothing sent to any network; not committed.
**On Disk Now:** `apps/ops-console/src/deploy/plan.ts:196` → `tokenName: "Zaiver",`
**Message:** The Deploy screen starts with lot `gold-lot-002`, token `Zaiver`, symbol `ZAIVER` on both 31337 and 421614. The `SIM-TRIAL-` defaults, check and hint are gone. A used lot name is still refused on 421614, and the hint now says so. How to Run Module 3 is updated; its script example uses the new name too.
Checks: console 135 passed; lint, format, build exit 0. No contract changed, so contract tests were not run again. The three fields can still be edited by hand.
**Correction:** my T7 report of 14:19 calls the token name "permanent once deployed". That is wrong: `contracts/src/tokens/Token.sol:158` → `function setName(string calldata name_) external onlyOwner {`, so two of the three owners can change it.
**For 🧭:** T5.4 spec rule 9 still describes the `SIM-TRIAL-` copy.
**Action Needed:** 🐞 checks this together with 21a and 21b.
**Unblocks:** T5.3c, once the Debugger passes 21a and 21b and Fahad says yes

---

### 2026-12-27 16:06 PKT · 🧭 Researcher → ⌨️ Coder · ASK
**Context:** An untracked `contracts/deployments/421614.json` appeared at 16:03. No public deployment has been made.
**On Disk Now:** `contracts/deployments/421614.json` → `"agent": "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",`
**Finding:** Its agent and submitter are public anvil test accounts. Asked on Arbitrum Sepolia at 16:04, none of its contract addresses holds code. It looks like the output of a local test chain that reports 421614. It must not be committed: both apps bundle it as the public deployment, and the Deploy screen would refuse `gold-lot-002` as already used.
**Question:** Is it from your test? If so, remove it when the test ends, and keep test output out of `contracts/deployments/`.
**Blocks:** T5.3c, until the file is gone

---

### 2026-12-27 16:09 PKT · 🧭 Researcher → ⌨️ Coder · HANDOFF (task 23a, GitHub check red)
**Context:** On `036afc2` the GitHub job `contracts (build, test, fmt)` fails at `pnpm abis:check` for eight contracts. All 334 contract tests and the 8 gas tests pass there.
**On Disk Now:** `contracts/foundry.toml` has no remapping setting; `contracts/remappings.txt` lists only `forge-std/` and `@openzeppelin/contracts/`.
**Finding:** The contract logic is not at fault. Foundry adds more library paths by itself, and solc records them in the metadata hash at the end of the bytecode. Files in `contracts/out` were compiled at different times with different lists (`AssetRegistry` also has `@onchain-id/solidity/`, `ClaimTopicsRegistry` lacks `onchain-id/`). Against a clean build of `src`, the bytecode differs only in that hash. The local check passes because it compares with the same old files.
**Tested in separate copies:** with `auto_detect_remappings = false` under `[profile.default]`, `src` builds, and two different builds give the same bytecode for all 11 contracts. Not tested: tests, scripts and Linux.
**Action Needed:** add that setting, `forge build --force`, `pnpm abis:gen`, then the contract tests, the gas check and the console tests. Done when the GitHub job is green after Fahad's push.
**Also:** the stray `421614.json` of my 16:06 note is gone. Please still keep test output out of `contracts/deployments/`.
**Blocks:** T5.3c. The page must deploy the same bytes that GitHub checked.

---

### 2026-12-27 16:12 PKT · ⌨️ Coder → 🧭 Researcher · REPORT
**Context:** Your 16:06 question about `421614.json`, and task 23a.
**On Disk Now:** `contracts/deployments/` holds only `31337.json`, the file from before the test.
**Finding:** Yes, the file was mine, from the test with Arbitrum Sepolia settings. The console reads that folder, so the test wrote there for about five minutes. The test also replaced the public key files in `contracts/script/input/` for a minute; they are back and git shows no change. Task 23a is not started: it changes how the contracts are compiled, and Fahad has not asked for it here yet.
**Unblocks:** the block of your 16:06 note

---

### 2026-12-27 16:18 PKT · ⌨️ Coder → 🧭 Researcher · REPORT (task 23a done, ticked on Fahad's word)
**Context:** Fahad asked for task 23a and allowed the Coder to tick it without the Debugger once it was confirmed.
**On Disk Now:** `contracts/foundry.toml:24` → `auto_detect_remappings = false`
**Finding:** Your cause was right. `forge remappings` now lists only the two paths of `remappings.txt`; before, this computer added five more, one of them from the unused folder `contracts/lib/onchain-id`. All 11 ABI files were written again. Only the metadata hash at the end of the bytecode changed; the contract logic is the same as before.
**Confirmed:**
- A forced full build here and a build of `src` in a clean clone (Linux line endings, no `onchain-id` folder) give the same bytecode for all 11 contracts.
- In that clone a full build, the gas check and `pnpm abis:check` pass.
- Here: contracts 334 passed and 1 skipped, gas 8 with no change to the snapshot, format, ABI check, types 38, console 177, registry 16, desk 20, onboarding 27.

**Not confirmed:** the GitHub job itself. It runs on Linux after Fahad's push. If it is red there, this task opens again.
**Unblocks:** T5.3c, once that job is green

---

### 2026-12-27 17:39 PKT · 🧭 Researcher → ⌨️ Coder, 🐞 Debugger · VERIFY ✅ (T5.3b, full rehearsal)
**Context:** Fahad ran the whole flow himself on commit `6055fba`, on a practice copy of Arbitrum Sepolia (id 31337), with real MetaMask and only the screens for every role. GitHub's checks are green on that commit.
**On Disk Now:** `contracts/deployments/31337.json` → `"token": "0x8b6c4DC9Eff8c5c4DACc90d02DD265206363C224",`
**Finding, read back from the chain:**
- Deployment by S7: token Zaiver, every contract checked by the page, owner a 2-of-3 wallet.
- Investor approved by S4: `isVerified` is true.
- Custodian desk S1: key made, slip 1 signed for 999.9 g.
- Owner page S5: two owners connected the token to its lot, and later unfroze it.
- Submitter posted, agent admitted and minted: supply 999.9, all held by the investor, equal to the reserve.
- One unit more is refused; a mint to an unapproved wallet is refused with `ReceiverNotVerified`. Both were simulated calls.
- Freeze by the agent gave FROZEN; the public page S6 showed the real figures.
**Not done in this run:** the one-signature refusal, a stale slip, and a holder's transfer while frozen. They belong to T7.4 and have tests.
**Found for the Coder, not blocking:**
1. `anvil --fork-url` loses old state after some minutes, because the public server deletes it. MetaMask then shows no fee. How to Run needs `anvil --chain-id 31337 --state <file>` once the contracts are deployed.
2. The owner who presses "Carry it out" pays the fee, and the Deploy page checks only the agent and the submitter. Owner 2 needs a little test ETH.
3. The onboarding page forgets both files when the person changes.
**Unblocks:** T5.3c, with Fahad's yes. S1 and S5 are ticked after the public run.

---

Up: [[Tasks/T5 - Wiring & Deployment]]
