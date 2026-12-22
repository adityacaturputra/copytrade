---
name: hourly-review
description: Runs the scheduled hourly trading review in copytrade (Stage A Dry-Run by default). Checks the pause kill switch, reads trading-style, lessons-learned, and active plans, and applies the NO-OP rule to avoid unnecessary writes or commits.
---

# Hourly Trading Review

Default mode: **DRY-RUN (Tahap A)** — read, analyze, and update `memory/` only when a real event occurs. Do **not** execute live orders or modify application code.

## Procedure

1. **Check Kill Switch:**
   - Check if `memory/PAUSE` exists.
   - If it exists, stop immediately and output: `PAUSED`.

2. **Load Context:**
   - Read `memory/trading-style.md`.
   - Read `memory/lessons-learned.md`.
   - List and read active files in `memory/plans/` (ignore `.gitkeep`).
   - If an MCP tool `copytrade/get_hourly_briefing` is directly available, call it.
   - Otherwise, if running in Remote cloud with `$COPYTRADE_MCP_TOKEN` injected via Network Secrets, call `POST https://129-226-82-76.sslip.io/mcp` (`tools/call` → `get_hourly_briefing`, headers `Authorization: Bearer $COPYTRADE_MCP_TOKEN`, `Content-Type: application/json`, `Accept: application/json, text/event-stream`). **Never print or log the token.**

3. **Apply NO-OP Rule:**
   - If there is no new market/position data (or MCP is not yet connected), no newly closed trade, and no material change required to any active plan:
     - **Do NOT modify any file or create a commit.**
     - Output exactly one line: `NO-OP`.

4. **Update Plans (Only on Real Change):**
   - For each new open position or material plan revision, create/update `memory/plans/<position_id>.md`:
     - Required fields: Symbol/Side, Opened (WIB), Entry/Size/Leverage, current SL/TP, Entry Thesis (1–2 sentences), **`Counter-Thesis (Risiko Gagal)`** (1 sentence), BEP/tighten trigger, Invalidation, and a timestamped revision log entry.
   - Never suggest removing Stop Loss or widening SL away from entry.
   - For newly closed positions, follow `.agents/skills/close-trade-eval/SKILL.md`.

5. **Guardrails:**
   - Only modify files inside `memory/`. Never edit `shared/`, `server/`, or `client/`.
   - Never write secrets, API keys, passwords, or tokens into any file or commit message.
