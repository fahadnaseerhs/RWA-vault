---
tags: [rwa-vault, m3, running]
---
# How to Run Module 3

M3 is a **Foundry** project under `contracts/`, deliberately outside the pnpm workspace (Foundry has its own toolchain). All commands below are run from `contracts/` unless noted.

> [!note] Checked 2026-12-24 from a clean clone on Windows
> - Commands are written for a Unix shell: use Git Bash on Windows. `jq` is also needed.

## Prerequisites
- **Foundry** (`forge`, `anvil`, `cast`). Install: `curl -L https://foundry.paradigm.xyz | bash` then `foundryup`. Where that host is blocked, `npm i -g @foundry-rs/forge @foundry-rs/anvil @foundry-rs/cast` installs the same binaries.
- **One compiler**, `0.8.26`; Foundry downloads it on first build. If `binaries.soliditylang.org` is blocked, put the GitHub release binary at `~/.svm/0.8.26/solc-0.8.26` and build with `FOUNDRY_OFFLINE=true`.

## 1. Fetch submodules (first time, or after clone)
```bash
git submodule update --init --recursive
```
**What it does:** pulls `contracts/lib/forge-std` and `contracts/lib/openzeppelin-contracts` (5.1.0). `onchain-id` is not a submodule: it is copied into `contracts/src/vendor/onchain-id/` (ADR `0031`). An old `contracts/lib/onchain-id` folder is unused.

## 2. Build
```bash
cd contracts && forge build
```
**Expected:** `Compiler run successful!`.

## 3. Test
```bash
cd contracts && forge test
```
**Expected (2026-12-24):** 307 tests pass (304 unit, 3 invariant) and 1 is skipped. The skipped one runs a real Safe on a local fork; set `M3_FORK_RPC_URL` to an Arbitrum Sepolia RPC to include it. The six `ERC3643AcceptanceTest` guarantees run unchanged against the real suite in `test/tokens/ERC3643AcceptanceImpl.t.sol`.

Run a single group:
```bash
forge test --match-contract ERC3643AcceptanceImpl -vvv
forge test --match-path test/registry/AssetRegistry.t.sol
forge test --match-test test_MintToUnverifiedReverts -vvv
```

## 4. Invariant run (T4.5)
```bash
forge test --match-path test/invariant/AttestedSupplyLeReserve.t.sol
```
Three invariants over random mint / burn / transfer / attest / freeze / unfreeze / warp sequences, with mints driven through the token: no mint ever creates supply beyond reserve, supply stays within reserve unless a downward attestation was accepted (ADR 0019 §3), and no mint succeeds while the asset is not LIVE or its reserve is stale (ADR 0021).

## 5. Gas snapshot (T7.2)
```bash
forge test --match-path test/gas/M3Gas.t.sol --isolate          # writes contracts/snapshots/M3Gas.json
FORGE_SNAPSHOT_CHECK=true forge test --match-path test/gas/M3Gas.t.sol --isolate   # CI check
```
Always run `M3Gas.t.sol` with `--isolate`: a bare `forge test` without `--isolate` overwrites `contracts/snapshots/M3Gas.json` with warm non-isolated values. CI excludes `test/gas/M3Gas.t.sol` from the non-isolated `forge test` step and runs it only under `--isolate` with `FORGE_SNAPSHOT_CHECK=true`.

## 6. Local devnet + deploy (T5.1)
Inputs come from the environment only (T5.1 spec §1). On anvil, the well-known anvil test keys are fine; never use them anywhere else.
```bash
anvil &                                         # local chain on :8545
export M3_OWNER_PK=<anvil key 0>  M3_AGENT_PK=<anvil key 1>  M3_KYC_ISSUER_PK=<anvil key 2>  M3_SUBMITTER_PK=<anvil key 4>
export M3_OWNER=$(cast wallet address $M3_OWNER_PK) \
       M3_AGENT=$(cast wallet address $M3_AGENT_PK) \
       M3_SUBMITTER=$(cast wallet address $M3_SUBMITTER_PK) \
       M3_KYC_ISSUER_KEY=$(cast wallet address $M3_KYC_ISSUER_PK) \
       M3_ASSET_REF=gold-lot-001 M3_TOKEN_NAME=Zaiver M3_TOKEN_SYMBOL=ZAIVER
# optional: M3_VALUATION_WINDOW (default 86400), M3_IDENTITY_STORAGE (reuse shared storage)
forge script script/DeployM3.s.sol --rpc-url local --broadcast
```
**Four different keys (D3).** Owner, agent, submitter and KYC issuer must be four different addresses, or the script stops with `RolesNotDistinct` before sending anything. Only `smoke()` and the submitter's own command need `M3_SUBMITTER_PK`.

**What it does:** deploys and wires topics (seeded with `KYC_TOPIC`) → KYC `ClaimIssuer` → trusted issuers → identity storage → identity registry → asset registry (τ set) → custodian attestation source → compliance + `AssetLiveModule` → token (binds compliance itself), unpauses the token last, runs `verifyWiring` (reverts `WiringMismatch("<what>")`), and writes `contracts/deployments/<chainid>.json`. It does **not** register an asset or call `setTokenFor`; that happens at onboarding (T6.1a). Off anvil, `M3_OWNER` must be a contract (`OwnerMustBeContract`); without `M3_OWNER_PK` the owner calls are printed and written to `contracts/deployments/<chainid>.owner-calls.json`, and the token stays paused.

**With a multisig owner** (Safe 1.4.1, 2 of 3; the chain must already have the Safe contracts):
```bash
# 0. once, before the deploy: create the Safe and use the printed address as M3_OWNER
forge script script/OwnerBatch.s.sol --sig "createSafe(address[3],uint256)" "[<owner1>,<owner2>,<owner3>]" 1 --rpc-url local --broadcast
# 1. deploy as above, without M3_OWNER_PK
# 2. print the hash; two owners each sign it on their own machine: cast wallet sign --no-hash <hash>
forge script script/OwnerBatch.s.sol --sig "hash()" --rpc-url local
# 3. send all owner calls as one transaction
M3_OWNER_SIGNATURES=<sig1>,<sig2> forge script script/OwnerBatch.s.sol --sig "execute()" --rpc-url local --broadcast
# 4. unpause and check the wiring; safe to run again
forge script script/DeployM3.s.sol --sig "finalize()" --rpc-url local --broadcast
```
Steps 2 and 3 also run the `setTokenFor` call that onboarding asks for (exit 2 in §7).

**Smoke (anvil only):** `forge script script/DeployM3.s.sol --sig "smoke()" --rpc-url local --broadcast` deploys, then onboards a FIXTURE lot end to end and prints `SMOKE OK: FIXTURE lot LIVE, supply 999900000000000000000`.

**Check the file against the chain:**
```bash
cast call $(jq -r .token deployments/31337.json) 'compliance()(address)' --rpc-url local    # == .compliance
cast call $(jq -r .assetRegistry deployments/31337.json) 'attestationSource()(address)' --rpc-url local  # == .attestationSource
```

**KYC a devnet wallet (`VerifyWallet`, anvil only):** gives the wallet an ONCHAINID with a KYC claim from the project issuer and registers it. Refuses off anvil with `VerifyWalletDevnetOnly()`.
```bash
export M3_WALLET_PK=<anvil key 3>                # the provider wallet's own key; devnet only
forge script script/VerifyWallet.s.sol --sig "run(address,uint16)" $(cast wallet address $M3_WALLET_PK) 586 --rpc-url local --broadcast
# prints: VERIFIED wallet 0x…  identity 0x…
```

## 7. Onboard an asset lot (T6.1a)
One-time setup, from the repo root: `pnpm install`, `pnpm --filter @rwa-vault/types build`, and `pnpm pq:addon` (builds the pq-core ML-DSA-65 addon with `cargo`; Rust 1.81+).

The four commands of a fresh devnet onboarding (AC-24), with the §6 environment still set:
```bash
# 1. deploy (from contracts/), §6
forge script script/DeployM3.s.sol --rpc-url local --broadcast
# 2. KYC the provider wallet (from contracts/), §6
forge script script/VerifyWallet.s.sol --sig "run(address,uint16)" $(cast wallet address $M3_WALLET_PK) 586 --rpc-url local --broadcast
# 3. a signed custodian attestation (from the repo root; anvil only). --ts takes now, stale, or Unix seconds
node scripts/onboard/make-fixture-attestation.mjs --asset gold-lot-002 --reserve 999900000000000000000 --seq 1 --ts now
# 4. onboard (from the repo root). Without --broadcast it is a dry run that sends nothing.
#    With both M3_AGENT_PK and M3_SUBMITTER_PK set, one person rehearses both roles
node scripts/onboard/run.mjs contracts/script/input/gold-lot-002.json --broadcast
```
**As two people:** the agent runs step 4 without `M3_SUBMITTER_PK` and stops at exit 5. The submitter then runs this with only `M3_SUBMITTER_PK` set, and the agent repeats step 4:
```bash
node scripts/onboard/run.mjs contracts/script/input/gold-lot-002.json --submit --broadcast
```
Use `node scripts/onboard/run.mjs` when the exit code matters: `pnpm m3:onboard` runs the same thing but pnpm turns every non-zero exit into `1`.

`contracts/script/input/gold-lot-002.json` is a ready example input: provider = anvil account 3, token = the address a fresh anvil deployment gives, attestation = the file step 3 writes. For your own lot, copy it and change `assetId`, the weights, `providerWallet`, `token` (= `.token` in `contracts/deployments/31337.json`) and the attestation path; `intendedSupply` must equal `grossWeight × fineness / 10000`.

Step 3 writes only under `contracts/.onboard/` (gitignored), so a rehearsal leaves git clean: the devnet custodian keypair (`keys/`, made once and reused), its public key and hash (`custodian.mldsa65.pub`, `custodian.json`) and the envelope `<slug>.seq<n>.att.json`. On anvil, stage 1 checks the signature against that devnet key when it exists; on any other chain it uses only the committed, registered key in `contracts/script/input/`.

**What it does.** Stage 1 (Node) validates the input with the T6.0 validator, checks the custodian's ML-DSA-65 signature against the custodian key (the committed `contracts/script/input/custodian.mldsa65.pub`, or on anvil the devnet key from step 3), whose `keccak256` must match `custodianKeyHash` in the `custodian.json` beside it, and writes `contracts/.onboard/<slug>.verified.json`. Stage 2 is `forge script script/OnboardAsset.s.sol` (no `--ffi`): pre-flight checks, then register → bind (`setTokenFor`, owner) → submit attestation → admit → mint, reading on-chain state first so a re-run continues instead of failing. It ends with a receipt (state, reserve, supply, seq, valuationTs, provider balance, envelope hash, the transaction hashes) and, on a FIXTURE lot, `MS1 FIXTURE ATTESTATION — NOT INDEPENDENTLY VERIFIED`.

**Exit codes** (of `node scripts/onboard/run.mjs`). `0` done (or "already live"), `1` the input file is invalid (every issue is listed as `<json pointer>: <message>`), `2` waiting for the owner multisig to call `setTokenFor` (the `to / data` is printed; re-run after it confirms), `3` the attestation was rejected before anything was sent (`BadAttestationSig`, `AttestationForOtherChain`, `AttestationForOtherAsset`, `CustodianKeyMismatch`, `CustodianKeyMissing`, `MalformedAttestation`), `4` the forge stage stopped on a named error, for example `ProviderNotVerified(0x…)` (run `VerifyWallet` first) or `AdmitRejected(…, "This valuation is 48 hours old; the limit is 24 hours. …")`. `AttestationMismatch(…)` means the record on chain is not what the custodian signed: stop and report it. `5` waiting for the submitter, `6` after sending, the registry does not hold the verified attestation, `7` the RPC cannot be reached (`RpcUnreachable`; the message says whether anything was sent). Nothing is sent when it exits 1 or 3, or when it exits 4 on a pre-flight check.

**Check it against the chain:**
```bash
cd contracts
cast call $(jq -r .assetRegistry deployments/31337.json) 'stateOf(bytes32)(uint8)' $(cast keccak gold-lot-002) --rpc-url local   # 2 = LIVE
cast call $(jq -r .assetRegistry deployments/31337.json) 'reserveOf(bytes32)(uint256)' $(cast keccak gold-lot-002) --rpc-url local
cast call $(jq -r .token deployments/31337.json) 'totalSupply()(uint256)' --rpc-url local     # == intendedSupply, ≤ reserve
```

**Tests:** `forge test --match-path test/registry/OnboardAsset.t.sol` (stage 2) and `pnpm test:onboard` (stage 1, needs `pnpm pq:addon`).

### 7b. The same onboarding in the console (T6.1b)
One-time, from the repo root, after §7's setup: `pnpm pq:wasm` (pq-core's WASM verifier; needs `cargo install wasm-pack --version 0.13.1 --locked`, the `wasm32-unknown-unknown` target and clang) and `pnpm --filter @rwa-vault/pq-core build`. After steps 1 and 3 of §7 (step 2, `VerifyWallet`, is not needed: approve the provider on the `#approve` page below; the page bundles `contracts/deployments/<chainid>.json` and the custodian key when it starts):
```bash
pnpm --filter @rwa-vault/ops-console dev        # http://localhost:5173
```
Connect with the **agent** or the **submitter** key: a browser wallet, or on anvil only "Anvil test key" with anvil key 1 (agent) or 4 (submitter). Any other key is refused. Each person opens the page with their own key. Then: **1 Asset** paste `contracts/script/input/gold-lot-002.json` (Next waits until the provider is KYC-verified) → **2 Attestation** load `contracts/.onboard/gold-lot-002.seq1.att.json` (the custodian signature is checked in the browser) → **3 Admit** "Register asset", then give the shown `to / data` to the owner multisig (on anvil: `cast send <to> <data> --rpc-url local --private-key $M3_OWNER_PK`) and press "Re-check", then, once clauses 1–4 are ticked, the submitter presses "Submit attestation" and the agent presses "Admit" → **4 Mint** → receipt with `supply ≤ reserve` ✅. This page can only register, submit an attestation, admit and mint.

**Approve an investor** (`http://localhost:5173/#approve`, T5.3a). Three people, each in their own browser; on anvil the investor is key 3, the KYC officer key 2, the agent key 1:
1. Investor: "Create my identity", then copy the link to the KYC officer.
2. KYC officer: opens the link, enters the country number (Pakistan is 586), ticks the box, "Sign the approval" (two free signatures, nothing is sent), then sends the new link back to the investor.
3. Investor: opens that link, "Add the signature", then sends the link to the agent.
4. Agent: opens or pastes the link, "Register the investor". "Approved" appears only when the chain's `isVerified` is true.

> [!warning] One officer key per network
> The officer's claim signature does not name the network. The KYC officer uses a separate key for each network, and the public network's officer key is never used on a practice copy.

> [!warning] One approval, one wallet (DBG-19)
> The officer also signs the chain, the identity registry, the wallet, the identity and the country. The agent's page offers no button when any of them differs. This protects the page only: an agent who calls `registerIdentity` directly can still list a second wallet of an approved identity.

**Freeze a lot** (`#freeze`, S3): agent only, with a reason that stays public. It stops new tokens; only the owners can undo it.

On Arbitrum Sepolia (421614) the console refuses the practice custodian key, and a valuation source that does not say "simulated custodian". The page there needs `contracts/deployments/421614.json`, which does not exist yet.

**Deploy the contracts** (`#deploy`, S7, T5.4). Needs a browser wallet with seven accounts: agent, submitter, KYC officer, three owners, investor. No key is typed in the page. For practice, start a copy of Arbitrum Sepolia under the practice chain id, and add it to the wallet as a network (RPC `http://127.0.0.1:8545`, chain id 31337):
```bash
anvil --fork-url https://sepolia-rollup.arbitrum.io/rpc --chain-id 31337
```
1. Paste the seven addresses, "Check wallets and network", "Start with this plan". The names are filled in, the same on both networks: lot `gold-lot-002`, token `Zaiver`, symbol `ZAIVER`. Two of the three owners can change the token's name and symbol later (`setName`, `setSymbol`); no screen does this yet.
2. Agent: owner wallet, nine contracts, KYC issuer (11 confirmations).
3. Two owners sign the ten setup calls (free).
4. Agent: "Send the setup", "Open the token".
5. The page runs the checks of `verifyWiring`; "Save the addresses" writes `contracts/deployments/<chainid>.json`. An older file of the same chain moves to `contracts/deployments/archive/`.

A closed page goes on where it stopped. Saving works only while the page runs from `pnpm --filter @rwa-vault/ops-console dev` on this computer. Every other network is refused, and Arbitrum Sepolia also refuses contracts that are not committed.

There is one public copy, and it is kept (Q40). If it ever has to be deployed again, use a new lot name: a slip names its chain and lot, not the registry, so an old slip would also fit the new copy. On Arbitrum Sepolia the page refuses a lot name that a saved deployment file already uses.

Where `anvil --fork-url` stops with `UnknownIssuer`, the computer's own certificate store is needed: put a small local relay started with `node --use-system-ca` in between. Never switch the certificate check off.

Where GitHub downloads are blocked, `pnpm pq:wasm` fails while wasm-pack tries to install `wasm-bindgen` itself. Install it yourself, then build without the auto-install (from `packages/pq-core`; the `wasm-opt` step is skipped, and the unoptimised package is fine for MS1):
```bash
cargo install wasm-bindgen-cli --version 0.2.127 --locked
WASM32_UNKNOWN_UNKNOWN_CLANG=clang RUSTFLAGS="-C link-arg=--error-unresolved-symbols" \
  wasm-pack build native --target web --out-dir ../pkg --release --locked --mode no-install
```

Tests: `pnpm --filter @rwa-vault/ops-console test` (component tests; the WASM clause-1 test runs when `pnpm pq:wasm` has been built).

### 7d. The public gold registry page (T6.4, S6)
Read-only, no wallet. After §6 and §7, from the repo root:
```bash
pnpm install && pnpm --filter @rwa-vault/gold-registry typecheck   # also builds packages/types and packages/ui
pnpm --filter @rwa-vault/gold-registry dev                         # http://localhost:5174
```
It shows chain 31337 unless `VITE_CHAIN_ID` says otherwise; `VITE_RPC_URL` replaces the node address. The contract addresses come from `contracts/deployments/<chainid>.json`.
Tests: `pnpm --filter @rwa-vault/ui test` and `pnpm --filter @rwa-vault/gold-registry test`.

### 7c. Custodian desk and re-attestation (T8)
The custodian key and slip book live **outside the git repo** (default `~/.qora-custodian`, or `--dir <path>`). The operator commands (`m3:attest`) never read a custodian private key.
```bash
# 1. Custodian generates an ML-DSA-65 keypair outside the repo (once)
pnpm m3:custodian keygen --dir /path/outside/repo/custodian

# 2. Custodian signs the next slip (book assigns seq; --seq and --reserve are forbidden)
pnpm m3:custodian sign --dir /path/outside/repo/custodian --asset gold-lot-002 --gross 1000000000000000000000 --fineness 9999

# 3. Verify any envelope using only the public key dir; inspect or rebuild the slip book
pnpm m3:custodian verify <envelope.att.json> --pub /path/to/pub
pnpm m3:custodian book gold-lot-002 --dir /path/outside/repo/custodian [--rebuild]
pnpm m3:custodian void --dir /path/outside/repo/custodian --asset gold-lot-002 --seq <n> --reason "..."
# a voided slip was posted anyway (VOID_SLIP_ON_CHAIN): acknowledge it before the next slip can be signed
pnpm m3:custodian ack  --dir /path/outside/repo/custodian --asset gold-lot-002 --seq <n> --reason "..."

# 4. Submitter posts (M3_SUBMITTER_PK only); agent re-attests a LIVE asset (M3_AGENT_PK only)
#    Without --broadcast both run every check, print what would be sent, and send nothing
M3_SUBMITTER_PK=... M3_CUSTODIAN_PUB_DIR=/path/to/pub pnpm m3:attest submit <envelope.att.json> --broadcast
M3_AGENT_PK=...     M3_CUSTODIAN_PUB_DIR=/path/to/pub pnpm m3:attest admit  <envelope.att.json> --broadcast
```
`m3:attest admit` refuses non-`LIVE` assets (use `m3:onboard` for initial admission). On Windows, `0600` file permissions are not enforced; keep the custodian folder restricted to your user account only.

Tests: `pnpm test:custodian` (needs `pnpm pq:addon`).

### 7e. The custodian desk screen (T8.3, S1)
Needs `pnpm install` and `pnpm pq:addon` once. From the repo root:
```bash
pnpm m3:desk                       # practice copy on this computer
pnpm m3:desk --network public      # Arbitrum Sepolia; the desk only reads it
```
The window shows an address (`http://127.0.0.1:5175`) and a code. Open the address, type the code, and leave the window open.

**First use:** create the key, then register its public half. The private key stays in `~/.qora-custodian-practice` or `~/.qora-custodian` (public), never in the page. Copy that folder to a drive you lock away. For the public network, commit the two files the desk writes in `contracts/script/input/`. On the practice copy the files go to `contracts/.onboard/`.

**Each day:** weigh, review, sign, save the slip file, and give it to the submitter. The submitter posts it in the console (§7b).

### 7f. Owner actions (T6.4, S5)
Page `#owners` of the operations console (§7b). It needs a deployment owned by the 2 of 3 owner wallet, as the Deploy screen makes. Owner 1 prepares an action, signs, and sends the link. Owner 2 opens the link, signs, and carries it out. Connecting the token to its lot is needed once for each lot, after the agent registers it.

## 8. The "bypass" demo (T6.3)
The chain refuses on its own; no script or console is involved. After §7 (the provider, anvil account 3, holds the lot), from `contracts/`:
```bash
TOKEN=$(jq -r .token deployments/31337.json)
UNVERIFIED=0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc   # anvil account 5, never KYC'd
cast send $TOKEN "transfer(address,uint256)" $UNVERIFIED 1 --rpc-url local --private-key $M3_WALLET_PK
# expect: Error: Failed to estimate gas: ... execution reverted: custom error 0x69d5fea9: ...
#         ReceiverNotVerified(0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc)
```
`0x69d5fea9` is `cast sig "ReceiverNotVerified(address)"`; cast prints the decoded name when it can read the project's build output. Nothing is sent, because the revert happens at gas estimation.

The automated version is `forge test --match-path test/registry/BypassTest.t.sol` (AC-17 as corrected by the T3 spec §10): a direct transfer or mint to an unverified wallet → `ReceiverNotVerified`; a mint while the asset is PENDING or FROZEN, while its valuation is stale, or beyond its reserve → `TransferNotCompliant(0x0, to, amount)`; a transfer while the asset is FROZEN still succeeds (ADR 0019 §6).

## Where things live
```
contracts/
├── foundry.toml          toolchain config (solc 0.8.26, optimizer 200)
├── remappings.txt        forge-std/ , @openzeppelin/contracts/
├── lib/                  submodules
├── src/                  access, identity, registry, compliance, tokens
├── test/                 unit, acceptance, invariant and script tests
├── script/               DeployM3, OwnerBatch, VerifyWallet, OnboardAsset; input/ = example lot + devnet custodian key
└── deployments/          <chainid>.json written by DeployM3 (31337 is gitignored)
scripts/onboard/          stage 1 of `pnpm m3:onboard` (Node: validate, verify ML-DSA-65, fixture generator)
```

Up: [[Module 3 - Registry & Compliance]] · Related: [[M3 Task Board and Todo]]
