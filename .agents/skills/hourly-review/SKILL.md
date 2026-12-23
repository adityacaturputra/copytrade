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
   - Read `memory/watchlist.md` (pre-trade candidates waiting for confirmation; max 3 active items with TTL).
   - List and read active files in `memory/plans/` (ignore `.gitkeep`).
   - If an MCP tool `copytrade/get_hourly_briefing` is directly available, call it **once**.
   - Otherwise, if running in Remote cloud with `$COPYTRADE_MCP_TOKEN` injected via Network Secrets, call it **EXACTLY ONCE** and save to `/tmp/briefing.json` (do NOT re-call `curl` repeatedly to re-parse fields). **Never print or log the token.**
     ```bash
     curl -sS --max-time 20 -X POST https://129-226-82-76.sslip.io/mcp \
       -H "Authorization: Bearer $COPYTRADE_MCP_TOKEN" \
       -H "Content-Type: application/json" \
       -H "Accept: application/json, text/event-stream" \
       -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_hourly_briefing","arguments":{"includeLive":true,"signalLimit":10,"logLimit":10}}}' \
       | python3 -c 'import json,sys; raw=sys.stdin.read(); lines=[l[6:] for l in raw.splitlines() if l.startswith("data: ")]; data=json.loads(lines[0] if lines else raw); brief=json.loads(data["result"]["content"][0]["text"]); open("/tmp/briefing.json","w").write(json.dumps(brief)); live=brief.get("live") or {}; sigs=live.get("recentSignals") or []; print(json.dumps({"paused":brief.get("paused"),"dryRun":brief.get("dryRun"),"demoOnly":brief.get("demoOnly"),"connected":live.get("connected"),"stats":live.get("stats"),"openCount":len(live.get("openPositions") or []),"closed24h":len(live.get("recentClosedPositions") or []),"pendingDrafts":len(live.get("pendingDrafts") or []),"latestSignal":sigs[0].get("sourceTimestamp") if sigs else None,"activeAccounts":len([a for a in (live.get("accounts") or []) if a.get("isActive")])}))'
     ```
     Only inspect `/tmp/briefing.json` further if `openCount > 0`, `closed24h > 0`, `pendingDrafts > 0`, or a new signal needs review.
   - Note: Discord/Telegram channel IDs live on each `Account` document (`live.accounts[].channelIds`); an empty `discordSources` array only means the legacy collection is unused.

3. **Verify Live Context Before Deciding:**
   - **Exchange live positions (zero blind spot):** Always call `get_account_balance` (and `get_open_orders` if pending orders exist) on each active Demo account (listed in `live.accounts` where `isActive: true`) **before** deciding `NO-OP` or `place_order` — MongoDB `openCount` alone will not show positions opened manually in Bybit or via MCP.
   - **Macro & market verification (only when evaluating a candidate or active position):**
     - Call `get_macro_context` (Fear & Greed + Funding Rate + OI crowding hint + High-Impact USD `economicCalendar.eventRisk` + top 5 `cryptoNews`). Treat `HIGH_IMPACT_SOON` as a volatility/anti-whipsaw caution before opening new entries.
     - Call `get_market_snapshot` (`symbol`) to verify **H4 → H1 → M15 (POI filter)** structure and deterministic **RSI(14), MACD(12,26,9), Stochastic(14,3,3)** against `memory/trading-style.md`.
   - **Position sizing (never do lot math in your head):** Before any `place_order`, always call `calculate_position_size` (`accountId`, `symbol`, `entryPrice`, `stopLossPrice`) and skip the trade if `meetsMinOrder` is `false`.

4. **Apply NO-OP Rule (Anti-Overtrading, Not Blind):**
   - If there is no new market/position data, no newly closed trade, and no material change required to any active plan or watchlist:
     - **Do NOT modify any file or create a commit.**
     - Output a concise **2-line telemetry + If–Then plan** (no essays):
       ```text
       NO-OP | open=<n> closed24h=<n> drafts=<n> latestSignal=<iso|none> | dryRun=<bool> demoOnly=<bool> paused=<bool> | reason=<1-line factual reason>
       NEXT: <concrete If-Then trigger to watch on the next H1/H4 close, e.g. new valid Discord signal / POI sweep / BEP or invalidation level>
       ```

5. **Update Watchlist / Plans & Demo Actions (Only on Real Change):**
   - **Pre-trade candidates (`memory/watchlist.md`):**
     - Add/update a row (max **3 active items**) only when a real new Discord/DraftTrade candidate appears, a waiting phase progresses (e.g. *waiting IDM sweep* → *swept, waiting H1 close*), or an item expires/invalidates.
     - Always include `If–Then Trigger`, `Invalidation`, and `Expire (WIB)` (TTL 4–6h). Remove expired/invalidated items.
   - **Active positions (`memory/plans/<position_id>.md`):**
     - For each new open position or material plan revision, create/update `memory/plans/<position_id>.md`:
       - Required fields: Symbol/Side, Opened (WIB), Entry/Size/Leverage, current SL/TP, Entry Thesis (1–2 sentences), **`Counter-Thesis (Risiko Gagal)`** (1 sentence), BEP/tighten trigger, Invalidation, and a timestamped revision log entry.
     - Never suggest removing Stop Loss or widening SL away from entry.
   - **Demo execution (`DEMO_ONLY` lock enforced server-side):**
     - Only call `place_order` / `update_sl_tp` / `close_position` / `cancel_order` on **Demo** accounts when the full checklist (`trading-style.md`, `get_macro_context`, `get_market_snapshot`, `calculate_position_size`) passes.
     - Never open a trade without a physical Stop Loss.
   - For newly closed positions, follow `.agents/skills/close-trade-eval/SKILL.md`.

6. **Guardrails:**
   - Only modify files inside `memory/`. Never edit `shared/`, `server/`, or `client/`.
   - Never write secrets, API keys, passwords, or tokens into any file or commit message.
