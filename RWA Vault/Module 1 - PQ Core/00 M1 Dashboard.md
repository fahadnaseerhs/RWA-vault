---
tags: [rwa-vault, m1, dashboard]
updated: 2026-11-28
---
# 🏛️ Module 1 — PQ Core Command Center

> **Index only.** Status, progress and agent assignments live in each note's frontmatter. Open the link to see them.

## 📊 Stage Progress (2026-12-27)

| Stage | Name | Tasks | Done | Status |
|---|---|---|---|---|
| 0 | Decision follow-through | 3 | **3** | ✅ 100% |
| 1 | Crate skeleton & Falcon slice | 18 | **18** | ✅ 100% |
| 2 | Full algorithm matrix | 17 | **17** | ✅ 100% |
| 3 | Runtime adapters | 15 | **15** | ✅ 100% — **VERIFY ✅ 2026-11-28** (PR #70 merged) |
| 4 | Conformance | 18 | **18** | ✅ 100% — **VERIFY ✅ 2026-12-27** (PR 84) |
| 5 | Benchmarks | 12 | 0 | 🟢 Unblocked — Fahad |
| 6 | ETHFALCON dispute verifier | 10 | 0 | ⬜ Blocked on S4 |
| 7 | Release gate | 9 | 0 | ⬜ Final stage |

**Overall: 71 / 102 tasks complete (70%)**

## 🧭 Navigation Hub
- **[[Module 1 - PQ Core|📘 Module hub]]**
- **[[Tasks/M1 Task Board and Todo|📋 M1 Task Board]]** (T0–T7)
- **[[Decisions/Open Questions for Fahad|🎯 M1 Open Questions]]**
- **[[Decisions/Decisions Log|📜 M1 Decisions Log]]**
- **[[Specs/M1 Task Breakdown|📐 Build-plan task breakdown]]**
- **[[Algorithms/Byte Contract and Sizes|🔢 Byte contract and sizes]]**

## 🗂️ Folder Structure
- **`Questions/`** — one Decision note per question (`Q<NN> - …`).
- **`Tasks/`** — one Task note per stage (`T<n> - …`), plus the board.
- **`Threads/`** — append-only Researcher ⇄ Coder ⇄ Debugger logs. `Threads/Rounds/` holds long briefs.
- **`Specs/`** — deep specifications; one copy only, linked not duplicated.
- **`Algorithms/`** — byte contract, size tables and decision flows.
- **`Understanding/`** — the explainer track, intuition first.
- **`Running/`** — build, test and CLI commands.

## 👥 Assignments (updated 2026-11-28)
- **Fahad (version 1, from 2026-12-25)** — **T4 Conformance** (S4-01 to S4-18) and **T5 Benchmarks** (S5-01 to S5-12). The assignment documents `ASS01 HAS.md` and `ASS01 FAW.md` in `docs/deliverables/assign task/` still describe the work, but not who does it.
- Ownership is in each task's frontmatter `assignee`. Acceptance criteria are in the task notes.

## 🧵 Threads
- [[Threads/Thread - T3 Runtime adapters|Thread T3 · Runtime adapters]] — closed with VERIFY ✅ (2026-11-28)
- [[Threads/Thread - T4 Conformance|Thread T4 · Conformance]] — closed with VERIFY ✅ (2026-12-27)

## 📌 Recent Milestones
- **2026-12-27:** T4 VERIFY ✅ — all 18 criteria pass, GitHub green on `d8572d8`.
- **2026-12-27:** Researcher ruled on the Debugger's T4 findings; ML-KEM must refuse invalid keys. → [[Threads/Thread - T4 Conformance|Thread T4]]
- **2026-11-28:** T3 VERIFY ✅ — PR #70 merged, all 13 AC pass. T4 and T5 unblocked.
- **2026-11-24:** Q03 decided (B) — SLH-DSA signing split kept, encoded in S3-10.
- **2026-11-22:** Hassan and Fawaz assigned T3 remainder / T4 / T5.

Up: [[00 Dashboard - Project Command Center]] · Parent: [[All Modules]]
