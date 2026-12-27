---
type: decision
id: M3-Q30
module: M3
status: decided
raised_by: researcher
raised_on: 2026-12-23
blocks: [M3-T5.3, M3-T7.4]
recommendation: "A — a local anvil chain forked from Arbitrum Sepolia, so the real multisig contracts are used"
decision: "Practise on the local fork; demonstrate MS1 on public Arbitrum Sepolia"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-25
---
# Q30 — Does the MS1 demo run on our own machine or on a public test network?

**Why it matters (plain words):** On our own machine the demo cannot fail because of the internet or an empty wallet, but
nobody outside can look at it afterwards. On a public network anyone can check it, but mistakes are visible and the
contracts cannot be patched (ADR 0025).

**Blocks:** T5.3 run B, T7.4 · **Does not block:** T5.2, T7.1, T7.2, T8

## Options
- **Option A — Local chain, forked from Arbitrum Sepolia, chain id 31337.** The real Safe multisig contracts are present,
  and every "fixture data only on a test machine" guard still works. · *Cost:* none beyond T5.3 · *Risk:* needs internet at
  start-up; no public link to show.
- **Option B — Public Arbitrum Sepolia.** · *Cost:* a new KYC command, a non-fixture custodian label, test ETH · *Risk:*
  slower; a wrong step is published; the Safe web app's support for this network is unconfirmed.
- **Option C — A for MS1, B afterwards as an extra.** · *Cost:* A now, B later · *Risk:* B may never happen; that is
  acceptable, because MS1 does not depend on it.

## Recommendation
**Option A**, because MS1's sentence is about a lot tokenised against an attested reserve, not about a public network, and
A already exercises the real multisig.

## Decision
**Practise on the local fork (option A), then hold the MS1 demonstration on public Arbitrum Sepolia, chain id 421614
(option B).** (Fahad Naseer, 2026-12-25)

This differs from option C: the public run is the demonstration itself, not an optional extra. The extra work it needs is
listed in [[Specs/T5.3 - Devnet Deployment and Smoke Spec|T5.3 §5]]. Each public deployment still needs Fahad's explicit yes.

Up: [[Open Questions for Fahad]] · Related: [[Decisions Log]], [[Specs/T5.3 - Devnet Deployment and Smoke Spec]]
