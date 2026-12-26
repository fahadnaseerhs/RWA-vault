---
tags: [rwa-vault, dashboard, moc]
updated: 2026-12-23
---
# 🛸 RWA Vault — Project Command Center

> **Single Source of Truth Dashboard** for Fahad and the Engineering Agents.  
> Status is derived from note frontmatter across `Questions/` and `Tasks/`. Zero duplicate status prose.

---

## 🎯 Quick Navigation
- **[[Project Modules To-Do (True Values)]]** — Verified code metrics and true completion percentages (M0–M11).
- **[[Agents/Protocol\|Agents Protocol & Master Prompt]]** — The 3-agent operating instructions and thread format.
- **[[_Templates/00 Vault Standard\|🔒 Vault Standard & Templates]]** — where every note goes and the locked templates for decisions, tasks, agent threads and concept notes.
- **[[Decisions Register]]** — every decision in the project, open and decided, in one table.
- **[[ADR Index]]** — Architecture Decision Records (0001–0031; 0028–0031 still `Reserved`).
- **[[Module 3 - Registry & Compliance/00 M3 Dashboard\|Module 3 Dashboard]]** — Current sprint command center.

---

## 🚦 Decision Radar

> Index only — every status below is read from the linked note's frontmatter. Full list: **[[Decisions Register]]**.

### ⏳ Open decisions for Fahad — Module 3
None.

### ✅ Decided
- **M3 Q01–Q16:** all decided 2026-10-27 — see [[Module 3 - Registry & Compliance/Decisions/Decisions Log|M3 Decisions Log]].
  **Q17 (2026-10-28):** 4 clauses and one custodian signer for MS1; insurer in Phase 2. **Q18 (2026-10-28):** clause 1 verified off-chain, hash anchored (ADR 0027). **Q19 (2026-10-28):** verify T6.0 → T6.2 protocol → build T1–T5 → T6.1a. **Q20 (2026-10-28):** local-only work pushed on the vault PR; PDF and PNGs restored. **Q21 (2026-10-28):** ADRs 0002–0027 Accepted; licence GPL-3.0. **Q22 (2026-10-28):** changed 2026-12-25: self-run in version 1, unaided run in version 2.
- **Custody C1–C10:** settled; **C11** (production custodian) deferred — see [[Open Questions - Custody & Tokenisation]].
- **Latest audit:** [[2026-10-27 - Decision Conflict Audit]] (19 decision conflicts, 5 process conflicts, ADR ↔ code check).

---

## ⚡ Active Agent Work & Execution Lanes

| Task / Feature | Active Agent & State | Current File / Focus | Active Discussion Thread |
|---|---|---|---|
| **T7.1 Test gate** | 👤 Fahad: commit and push | Verified locally; needs green GitHub checks | [[Module 3 - Registry & Compliance/Threads/Thread - T7 Acceptance & MS1 Readiness\|Thread T7]] |
| **Module 3 screens (T6.4, T5.4)** | ⌨️ Coder | Work order batch 6 | [[Module 3 - Registry & Compliance/Threads/Thread - T5 Wiring & Deployment\|Thread T5]] |
| **T8.3 Custodian screen** | ⌨️ Coder, after the Deploy screen | screen S1 | [[Module 3 - Registry & Compliance/Threads/Thread - T8 Custodian Attestation Portal\|Thread T8]] |

---

## 📋 Open Actions for Fahad
1. Create the three owner keys for the version 1 demonstration and share only their public addresses (Q31).
1. Do the self-run of [[How to Run Module 3]] once the Debugger's high defects are fixed (Q22).
2. Merge the vault-standardization PR (it now carries the local code work, Q20).

---

Up: [[Project Memory]] · Sub-Dashboards: [[Module 3 - Registry & Compliance/00 M3 Dashboard]]
