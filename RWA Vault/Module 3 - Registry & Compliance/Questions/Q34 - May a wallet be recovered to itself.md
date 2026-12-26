---
type: decision
id: M3-Q34
module: M3
status: decided
raised_by: debugger
raised_on: 2026-12-25
blocks: []
recommendation: "A — refuse it with a named error"
decision: "A — Refuse it with a named error, RecoverySameWallet"
decided_by: "Fahad Naseer"
decided_on: "2026-12-25"
adr: none
tags: [rwa-vault, decision]
updated: 2026-12-25
---
# Q34 — Should the token refuse to "recover" a wallet to itself?

**Why it matters (plain words):** `recoveryAddress` moves a holder's tokens from a lost wallet to a new one, then deletes the lost wallet's identity record. If the
same address is given for both, the tokens stay but the holder's identity is deleted, so they can no longer receive tokens. The contracts
cannot be patched after deployment (ADR 0025).

**Blocks:** nothing today; it should be settled before the public deployment (T7.4) · **Does not block:** DBG-01 to DBG-05

## Options
- **Option A — Refuse it with a named error.** One check at the start of `recoveryAddress` in `Token.sol`. · *Cost:* one check, one test, new
  ABIs · *Risk:* none found; no valid use of this case is known.
- **Option B — Leave it and document it.** · *Cost:* one line in the runbook · *Risk:* an operator's copy-paste mistake removes a real
  holder's identity until an agent registers it again.

## Recommendation
**Option A**, because the check is cheap now and impossible to add to a deployed token.

## Decision
**Option A.** (Fahad Naseer, 2026-12-25) Specified in [[Specs/T3 - ERC-3643 Token Build Spec|T3 spec]] §5; to be built before any public deployment.

Up: [[Open Questions for Fahad]] · Related: [[Threads/Rounds/T7 - Debugger Report (M3 gate)|Debugger report]] §4, ASK-2, [[Threads/Thread - T3 ERC-3643 Token|Thread T3]]
