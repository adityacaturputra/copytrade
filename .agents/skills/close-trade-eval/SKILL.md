---
name: close-trade-eval
description: Archives a closed trade from memory/plans/ into memory/journal/YYYY-MM/, computes R-multiple and rule adherence against trading-style.md, and appends at most one concise rule to memory/lessons-learned.md.
---

# Close Trade Evaluation & Archive

Use when an active position in `memory/plans/<position_id>.md` has closed.

## Procedure

1. **Move Plan to Journal:**
   - Destination: `memory/journal/YYYY-MM/<YYYY-MM-DD>-<position_id>.md`.
   - Preserve the original thesis, `Counter-Thesis`, SL/TP history, and revision log.

2. **Fill Evaluation Block:**
   - **Hasil:** Realized PnL (`$`) and **`R-multiple`** (e.g., `+1.8R` or `-1.0R`).
   - **Kepatuhan `trading-style.md`:** `Ya` or `Tidak` (+ 1 concise reason if `Tidak`).
   - **Apakah `Counter-Thesis` terjadi?** `Ya` / `Tidak` (1 line).

3. **Compound Lesson (Optional, Max 1 Entry):**
   - Only append to `memory/lessons-learned.md` if there is a concrete, repeatable insight or rule violation.
   - Keep it to 1 row: Date | Tag | Root Cause | Concrete Pre-Trade Rule.
   - **Anti-bloat rule:** Keep active rules in `memory/lessons-learned.md` at **≤ 20 rows**. If exceeded, consolidate or archive older redundant entries first.

4. **Guardrails:**
   - Only modify files inside `memory/`.
   - Never record API keys, passwords, tokens, or personal credentials.
   - Sync to GitHub via `hourly-review/SKILL.md` Step 6 (use `gh api` `PUT` for the new journal file and `DELETE` for the removed `memory/plans/<position_id>.md` if `git push` hits proxy `HTTP 403`).
