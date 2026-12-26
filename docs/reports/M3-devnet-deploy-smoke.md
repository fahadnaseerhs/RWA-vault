# Module 3 — Devnet Deployment & Smoke Report (T5.3)

**Date:** 2026-12-24  
**Branch:** `feat/finance-modules` (working tree on top of `8ce4f4c`, uncommitted)  
**Spec:** `RWA Vault/Module 3 - Registry & Compliance/Specs/T5.3 - Devnet Deployment and Smoke Spec.md`  
**Toolchain:** Foundry `1.7.1`, Node.js `v24.13.1`, Windows

> **MS1 FIXTURE DISCLOSURE (AC-T5.3-6):**  
> The asset onboarded in this report (`gold-lot-002`) is a **FIXTURE** lot (`MS1 FIXTURE ATTESTATION — NOT INDEPENDENTLY VERIFIED`).  
> All actors in Run A are **simulated** using well-known local `anvil` development accounts (no private keys are printed in this report):
>
> - Owner (simulated governance): anvil account 0 (`0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`)
> - Agent (Tier 1 onboarding/admit/mint): anvil account 1 (`0x70997970C51812dc3A010C7d01b50e0d17dc79C8`)
> - KYC Issuer (simulated ECDSA claim issuer): anvil account 2 (`0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC`)
> - Provider wallet (asset owner receiving initial mint): anvil account 3 (`0x90F79bf6EB2c4f870365E785982E1f101E93b906`)
> - Attestation Submitter (Tier 1, D3-distinct from Agent): anvil account 4 (`0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65`)
> - Custodian (simulated off-chain ML-DSA-65 signer): devnet fixture keypair generated into gitignored `contracts/.onboard/keys/`

---

## Run A — Plain Local `anvil` (Chain ID `31337`)

**Status:** **PASS** (AC-T5.3-1, AC-T5.3-5, AC-T5.3-6)

### Deployed Contract Addresses

| Contract                     | Address                                      |
| ---------------------------- | -------------------------------------------- |
| `ClaimIssuer` (KYC)          | `0x663F3ad617193148711d28f5334eE4Ed07016602` |
| `ClaimTopicsRegistry`        | `0x8464135c8F25Da09e49BC8782676a84730C318bC` |
| `TrustedIssuersRegistry`     | `0x71C95911E9a5D330f4D621842EC243EE1343292e` |
| `IdentityRegistryStorage`    | `0x948B3c65b89DF0B4894ABE91E6D02FE579834F8F` |
| `IdentityRegistry`           | `0x712516e61C8B383dF4A63CFe83d7701Bce54B03e` |
| `AssetRegistry`              | `0xbCF26943C0197d2eE0E5D05c716Be60cc2761508` |
| `CustodianAttestationSource` | `0x59F2f1fCfE2474fD5F0b9BA1E73ca90b143Eb8d0` |
| `ModularCompliance`          | `0xC6bA8C3233eCF65B761049ef63466945c362EdD2` |
| `AssetLiveModule`            | `0x1275D096B9DBf2347bD2a131Fb6BDaB0B4882487` |
| `Token` (`qXAU-002`)         | `0x05Aa229Aec102f78CE0E852A812a388F076Aa555` |

### Summary of Steps & Sanitized Output

1. **`DeployM3.s.sol --broadcast`** → exit `0`, `ONCHAIN EXECUTION COMPLETE & SUCCESSFUL.`
2. **`VerifyWallet.s.sol --sig "run(address,uint16)" 0x90F79bf6EB2c4f870365E785982E1f101E93b906 586 --broadcast`** → exit `0`, `VERIFIED wallet 0x90F79bf6EB2c4f870365E785982E1f101E93b906`.
3. **`make-fixture-attestation.mjs --asset gold-lot-002 --reserve 999900000000000000000 --seq 1 --ts now`** → wrote `contracts/.onboard/gold-lot-002.seq1.att.json` (`seq 1`, `valuationTs 1798108173`).
4. **`node scripts/onboard/run.mjs contracts/script/input/gold-lot-002.json --broadcast`** (run 1) → exit `0`:
   - `clause 1: custodian signature valid (pq-core ml-dsa-65 0.0.1), seq 1`
   - `state       LIVE` (`stateOf == 2`)
   - `reserveOf   999900000000000000000`
   - `totalSupply 999900000000000000000`
   - `balance     999900000000000000000`
   - `envelope    0xa04fb2ff9d83f2514c312dc1edf8a91bf65ad1c2207ed40cd32d6d8cf91cc387`
   - `MS1 FIXTURE ATTESTATION — NOT INDEPENDENTLY VERIFIED`
   - `ONBOARD_STATUS=MINTED`
   - `registry check: the admitted record is the attestation the custodian signed`
   - Transactions:
     - `0x1766c15d960e1283b24a8c05794c807770884496337ee3f652c076179cf52f75` — `register(bytes32,bytes32,string)`
     - `0x4c2b491f8c39b61810dc68a162d96786a70fe3074aca7473b6c68021248edecc` — `setTokenFor(bytes32,address)`
     - `0xf68f5cafb697933e710921c2d526fde33f8fbb29a2a2bfd3a2ebd39228fcd529` — `submitAttestation((bytes32,uint256,uint64,uint64),bytes32)`
     - `0xf145c5df921bed50c621a087617c1b6b38527b97fb9dcdc4fea5f561066062ef` — `admit(bytes32,uint256)`
     - `0xc052852d49aa2538fb6700e206cf21c679560f0d02504088f51b96df4ae84195` — `mint(address,uint256)`
5. **`node scripts/onboard/run.mjs contracts/script/input/gold-lot-002.json --broadcast`** (run 2, idempotency) → exit `0`:
   - `Asset is already live; nothing to do.`
   - `ONBOARD_STATUS=ALREADY_LIVE`
   - `transactions: none sent by this run`
6. On-chain readback: `stateOf(gold-lot-002) = 2` (`LIVE`), `totalSupply() = 999900000000000000000` (`9.999e20`).

---

## Run B — Local Fork of Arbitrum Sepolia (`--chain-id 31337`)

**Status:** **BLOCKED — Fork endpoint unreachable in this environment** (per T5.3 §4: no EOA owner was substituted for the Safe multisig).

### Exact Error Output

```text
anvil --fork-url https://sepolia-rollup.arbitrum.io/rpc --chain-id 31337 --port 8545

Error: failed to get fork block number

Context:
- Error #0: error sending request for url (https://sepolia-rollup.arbitrum.io/rpc)
- Error #1: client error (Connect)
- Error #2: invalid peer certificate: UnknownIssuer
```

**Action required to close AC-T5.3-2, AC-T5.3-3, AC-T5.3-4:**  
Re-run Run B from a machine/network where `https://sepolia-rollup.arbitrum.io/rpc` presents a trusted TLS certificate (or pass a local fork RPC URL). Do **not** disable TLS verification and do **not** replace the Safe multisig with an ordinary EOA key.

---

## Acceptance Criteria Status

| AC        | Status                       | Evidence                                                                                        |
| --------- | ---------------------------- | ----------------------------------------------------------------------------------------------- |
| AC-T5.3-1 | Passed locally (uncommitted) | Run A ended `LIVE`, `supply=999900000000000000000`, run 2 printed `ALREADY_LIVE` and sent 0 txs |
| AC-T5.3-2 | Pending Run B                | Fork RPC unreachable (`UnknownIssuer`)                                                          |
| AC-T5.3-3 | Pending Run B                | Fork RPC unreachable (`UnknownIssuer`)                                                          |
| AC-T5.3-4 | Pending Run B                | Fork RPC unreachable (`UnknownIssuer`)                                                          |
| AC-T5.3-5 | Passed                       | No private keys in report; runtime `.onboard/` and `deployments/31337.*` deleted after runs     |
| AC-T5.3-6 | Passed                       | Lot labeled `FIXTURE`; all simulated parties named above                                        |
