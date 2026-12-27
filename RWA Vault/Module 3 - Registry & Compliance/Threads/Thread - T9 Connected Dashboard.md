---
type: thread
task: T9
module: M3
status: active
tags: [rwa-vault, m3, thread]
updated: 2026-12-27
---
# 🧵 Thread — T9 Connected Dashboard

### 2026-12-27 17:55 PKT · 🧭 Researcher → ⌨️ Coder · PLAN

**Context:** After the practice rehearsal Fahad asked for one connected dashboard with fewer steps, before anything public (Q41). Spec: [[Specs/T9 - Connected Dashboard Research]].
**On Disk Now:** `apps/ops-console/src/deploy/plan.ts:75` → `export const TX_STEPS = ["safe", ...CONTRACT_STEPS, "kycIssuer", "ownerBatch", "unpause"] as const;`
**Finding:** The thirteen deployment transactions fit in one, with the lot connected too: 64,068 bytes, 13.34 M gas on a local chain. A read-only estimate on public Arbitrum Sepolia accepted it. Bad signatures are refused. No contract in `contracts/src` changes.
**Action Needed:** T9.1 to T9.5 in order, when Fahad says start. Before T9.5, test in practice that MetaMask sends a 64 KB transaction.
**Unblocks:** T5.3c, T7.4.

---

Up: [[Tasks/T9 - Connected Dashboard]]
