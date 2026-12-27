---
type: dashboard
tags: [rwa-vault, m3, decisions, index]
updated: 2026-12-27
---
# 🎯 M3 Questions Index

> Index only. Each question's status and answer live in its own note in `Questions/` (frontmatter `status`).
> Format: [[_Templates/Template - Decision|Template - Decision]]. Decided answers are listed in [[Decisions Log]].

## ⏳ Open — waiting on Fahad

| # | Question | Recommendation |
|---|---|---|
| — | None open | — |

## ✅ Decided

| #                                                                         | Question                       | Decision                                                                                  | ADR                                              |
| ------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------ |
| [[Questions/Q01 - Build our own ONCHAINID + T-REX, or vendor To\|Q01]]    | Implementation strategy        | C — hybrid: vendor `onchain-id`, build the rest                                           | `0012`                                           |
| [[Questions/Q02 - Which claim topics make a wallet verified, an\|Q02]]    | Claim topics                   | A — single `KYC` topic                                                                    | none (scope)                                     |
| [[Questions/Q03 - Who is the trusted claim issuer, and how does\|Q03]]    | Claims vs reserve cryptography | A — claims ECDSA, reserve ML-DSA-65                                                       | `0013`                                           |
| [[Questions/Q04 - Is asset is LIVE a Compliance Module, or a mi\|Q04]]    | Asset liveness enforcement     | A — `AssetLiveModule` in ModularCompliance                                                | `0014` (§ transfer half superseded by `0019` §6) |
| [[Questions/Q05 - Where does reserve amount + valuation freshne\|Q05]]    | Reserve source seam            | A — stubbed `IReserveAttestationSource`                                                   | `0017`                                           |
| [[Questions/Q06 - Which transfer-restriction compliance modules\|Q06]]    | Transfer-restriction scope     | A — AssetLiveModule only for MS1                                                          | none (scope)                                     |
| [[Questions/Q07 - Map ERC-3643 owneragent roles onto the M2 thr\|Q07]]    | Role ↔ key-tier mapping        | `owner` 2-of-3 multisig, `agent` Tier 1 key                                               | `0015`                                           |
| [[Questions/Q08 - One token per asset (TokenFactory), or a shar\|Q08]]    | Token granularity              | A — one token per asset                                                                   | `0016`                                           |
| [[Questions/Q09 - What is the minimal provider console — real U\|Q09]]    | Provider console surface       | B — ops-console UI, Foundry script first                                                  | `0026`                                           |
| [[Questions/Q10 - Enable `forcedTransfer` `recoveryAddress` for\|Q10]]    | Agent recovery powers          | Implement; off the MS1 demo path; multisig + timelock                                     | `0015`                                           |
| [[Questions/Q11 - Is the insurer a required co-signer on the re\|Q11]]    | Insurer co-signer              | B — 2-of-2 + 5th clause, *conditional on gas + M2 schema* → MS1 scope reopened as **Q17** | none yet                                         |
| [[Questions/Q12 - Who operates the onboarding console the provi\|Q12]]    | Console operator               | (a) internal operator for MS1                                                             | none (scope)                                     |
| [[Questions/Q13 - Valuation Freshness Window tau\|Q13]]                   | Freshness window τ             | A — 24 h, set via setter; tests ≤ 1 h                                                     | `0018`                                           |
| [[Questions/Q14 - What happens when a new attestation shows les\|Q14]]    | Downward attestation           | B — accept, emit `UnderReserve`, block mints                                              | `0019` §3                                        |
| [[Questions/Q15 - Are M3's contracts upgradeable (proxy-based)\|Q15]]     | Upgradeability                 | A — immutable plain deploys                                                               | `0025`                                           |
| [[Questions/Q16 - May a holder transfer tokens of a FROZEN asse\|Q16]]    | FROZEN token transfers         | A — FROZEN blocks minting only                                                            | `0019` §6                                        |
| [[Questions/Q17 - Does the insurer co-sign at MS1, or after it\|Q17]]     | Insurer co-sign at MS1?        | B — 4 clauses + 1 custodian for MS1; insurer in Phase 2 (2026-10-28)                      | `0017`                                           |
| [[Questions/Q18 - Where is the ML-DSA-65 signature checked for MS1\|Q18]] | Where clause 1 is checked      | A — off-chain verify, Tier 1 submitter, anchored hash (2026-10-28)                        | `0027`                                           |
| [[Questions/Q19 - What does the Coder do while T6 waits for T1-T5\|Q19]]  | Task 6 order                   | A — verify T6.0 → T6.2 protocol → T1–T5 → T6.1a (2026-10-28)                              | none (sequencing)                                |
| [[Questions/Q20 - Push the local-only work to GitHub\|Q20]]               | Local-only work                | A — pushed on the vault PR; PDF and PNGs restored (2026-10-28)                            | none                                             |
| [[Questions/Q21 - Accept the ADRs and settle the licence\|Q21]]           | ADR acceptance; licence        | Accept all 26 (0002–0027); GPL-3.0 (2026-10-28)                                           | `0001`                                           |
| [[Questions/Q22 - Who runs the T6.2 unaided onboarding rehearsal\|Q22]]   | T6.2 tester                    | V1: Fahad's self-run; V2: Hassan or Fawaz, unaided (changed 2026-12-25)    | none                                             |
| [[Questions/Q27 - Does MAX_CLAIM_TOPICS stay at 15\|Q27]] | Claim topic limit | B — lowered to 5 (2026-11-12) | none |
| [[Questions/Q28 - Six or seven ERC-3643 acceptance guarantees\|Q28]] | Six or seven guarantees | A — six (2026-11-12) | none |
| [[Questions/Q29 - Which IdentityRegistry agent model after the PR 5 merge\|Q29]] | IdentityRegistry agent model | PR #5 agent roles and storage (2026-11-22) | none |
| [[Questions/Q30 - Which network does the MS1 demo run on\|Q30]] | MS1 demo network | Practise on the local fork; demonstrate on public Arbitrum Sepolia (2026-12-25) | none |
| [[Questions/Q31 - Who are the three owners of the 2-of-3 multisig\|Q31]] | Owner key holders | V1: Fahad holds all three, disclosed; V2: one key each (2026-12-25) | none |
| [[Questions/Q32 - Is the custodian portal a command line or a screen for MS1\|Q32]] | Custodian portal form | **Screens, not a command line, for every person** (changed 2026-12-26) | none |
| [[Questions/Q33 - Does m3-attest send only with --broadcast\|Q33]] | `m3:attest` default | A — Preview by default; send only with `--broadcast` (2026-12-25) | none |
| [[Questions/Q34 - May a wallet be recovered to itself\|Q34]] | Recovery into the same wallet | A — Refuse it with `RecoverySameWallet` (2026-12-25) | none |
| [[Questions/Q35 - What happens when a voided slip is posted anyway\|Q35]] | Void slip posted anyway | A — Stop and raise an alarm until a person acknowledges it (2026-12-25) | none |
| [[Questions/Q37 - How is the custodian slip book protected against tampering\|Q37]] | Slip book tamper protection | B — signed transparency log with independent witnesses, production protocol (2026-12-25) | none |
| [[Questions/Q38 - When do we build the slip book protocol\|Q38]] | Slip book protocol timing | **Deferred** until after the demo and after February 2027; stage 1 stays now (2026-12-26) | none |
| [[Questions/Q39 - Are the contracts deployed by a command or a screen\|Q39]] | Deploy by command or screen | B — a Deploy screen; rehearsal and deployment both through screens (2026-12-27) | none |
| [[Questions/Q40 - Do we deploy a test copy to the public network first\|Q40]] | One public copy or a test copy first | One public copy, kept and improved (changed 2026-12-27) | none |
| [[Questions/Q41 - Is the dashboard built before the public deployment\|Q41]] | Dashboard before the public deployment | A — dashboard first; Module 3 closed for now (2026-12-27) | none |

Cross-cutting custody decisions C1–C11: [[Open Questions - Custody & Tokenisation]]. All decisions in one place: [[Decisions Register]].

Up: [[00 M3 Dashboard]] · Related: [[Decisions Log]], [[ADR Index]]
