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

3. **Apply NO-OP Rule (Anti-Overtrading, Not Blind):**
   - If there is no new market/position data, no newly closed trade, and no material change required to any active plan:
     - **Do NOT modify any file or create a commit.**
     - Output a concise **2-line telemetry + If–Then plan** (no essays):
       ```text
       NO-OP | open=<n> closed24h=<n> drafts=<n> latestSignal=<iso|none> | dryRun=<bool> demoOnly=<bool> paused=<bool> | reason=<1-line factual reason>
       NEXT: <concrete If-Then trigger to watch on the next H1/H4 close, e.g. new valid Discord signal / POI sweep / BEP or invalidation level>
       ```

4. **Update Plans (Only on Real Change):**
   - For each new open position or material plan revision, create/update `memory/plans/<position_id>.md`:
     - Required fields: Symbol/Side, Opened (WIB), Entry/Size/Leverage, current SL/TP, Entry Thesis (1–2 sentences), **`Counter-Thesis (Risiko Gagal)`** (1 sentence), BEP/tighten trigger, Invalidation, and a timestamped revision log entry.
   - Never suggest removing Stop Loss or widening SL away from entry.
   - For newly closed positions, follow `.agents/skills/close-trade-eval/SKILL.md`.

5. **Guardrails:**
   - Only modify files inside `memory/`. Never edit `shared/`, `server/`, or `client/`.
   - Never write secrets, API keys, passwords, or tokens into any file or commit message.
