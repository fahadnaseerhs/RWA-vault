---
tags: [rwa-vault, m3, task]
type: task
id: M3-T5
status: deferred
agent: coder
progress: 2/4
unblocked_by: ["Q07=A", "Q15=A"]
spec: "[[Specs/T5.1 - Deploy Script Spec]]"
updated: 2026-12-27
---
# 📋 Task Group T5 — Wiring & Deployment

> **Decisions Applied:** Q7=A (Owner = 2-of-3 multisig, Agent = Tier 1 service key, ADR 0015), Q15=A (Immutable deploys, ADR 0025).  
> Status lives in frontmatter.

## Blockers (as of 2026-12-27)
| Blocker | Kind | Owner | Clears when |
|---|---|---|---|
| Dashboard before the public deployment ([[Questions/Q41 - Is the dashboard built before the public deployment\|Q41]]) | task | ⌨️ Coder | T9.1 to T9.5 are done and Fahad says yes |

### Subtasks Checklist
- [x] **T5.1** ✅ Deploy script in `contracts/script/DeployM3.s.sol` wiring Token ↔ Registries ↔ Storage ↔ Topics ↔ Compliance ↔ AssetLiveModule.
- [x] **T5.2** ✅ Role assignment per ADR 0015 (`owner` = 2-of-3 multisig, `agent` = Tier 1 service key; setters behind multisig). Spec: [[Specs/T5.2 - Role Assignment and Multisig Spec]].
  - 🔑 **D3, decided 2026-10-28: the submitter and the agent are TWO SEPARATE ADDRESSES at the same Tier 1.** Deploy and record both; do not reuse one key for the two roles. A compromised submitter can assert a false reserve but not mint against it, and a compromised agent can mint but not fabricate the attestation justifying it. ADR `0015` maps the tiers but never said whether the two were one address, and it is now Accepted and immutable, so this decision lives in [[Decisions Log]] until the documentation pass gives it its own record.
- [ ] **T5.3** Devnet deployment and smoke script onboarding one gold lot. Spec: [[Specs/T5.3 - Devnet Deployment and Smoke Spec]].
  - [x] **T5.3a** ✅ Investor approval (screen S4) and a "simulated custodian" slip that work on public **Arbitrum Sepolia**. Spec: [[Specs/T5.3a - Investor Approval and Slip on Arbitrum|T5.3a spec]]. Verified 2026-12-27 by the 🐞 Debugger with Fahad's permission; [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report §11]].
  - [x] **T5.3b** ✅ 👤 Fahad rehearses the whole flow on a fork **through the screens** (T6.4), onboarding through the 2-of-3 owner wallet included.
  - ~~**T5.3d** Early test copy.~~ Dropped: one public copy only ([[Questions/Q40 - Do we deploy a test copy to the public network first|Q40]], changed 2026-12-27).
  - [ ] ⏸️ **T5.3c** (deferred, now in [[Tasks/T9 - Connected Dashboard|T9]]) 👤 Deploy the gold registry and token on public Arbitrum Sepolia. This is where the gold tokens live; QORA runs no blockchain of its own, and chain 31337 is practice only. Needs Fahad's explicit yes, three public owner addresses and test ETH.
- [x] **T5.4** ✅ Deploy screen S7 ([[Questions/Q39 - Are the contracts deployed by a command or a screen|Q39]]). Spec: [[Specs/T5.4 - Deploy Screen Spec|Deploy screen spec]]. Verified 2026-12-27 by the 🐞 Debugger with Fahad's permission; [[Threads/Rounds/T7 - Debugger Report (M3 gate)|report §11]].

Up: [[M3 Task Board and Todo]] · Thread: [[Threads/Thread - T5 Wiring & Deployment]]
