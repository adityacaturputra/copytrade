---
name: hourly-review
description: Runs the scheduled hourly trading review in copytrade (DEMO_LIVE mode by default; Real accounts hard-rejected by DEMO_ONLY lock). Checks the pause kill switch, reads trading-style, lessons-learned, and active plans, verifies live Demo balances/macro/market context, executes qualifying Demo setups with mandatory SL, and applies the NO-OP rule when no real event occurs.
---

# Hourly Trading Review

Default mode: **`DEMO_LIVE` (Tahap B — Demo accounts ONLY)** — `ALLOW_REAL_ACCOUNTS=false` (`DEMO_ONLY` lock) is hard-enforced by `copytrade-mcp`, so Real accounts are always rejected server-side. Autonomous execution is allowed **only** on active **Demo** accounts when the full checklist in `memory/trading-style.md` passes with mandatory physical Stop Loss. Do **not** modify application code (`shared/`, `server/`, `client/`, `mcp/`).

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
     - Call `get_market_snapshot` (`symbol`) to verify **W1 → D1 → H4 → H1 → M15 (POI filter)** structure, `periodLow/periodHigh`, and deterministic **RSI(14), MACD(12,26,9), Stochastic(14,3,3)** against `memory/trading-style.md`.
   - **Position sizing (never do lot math in your head):** Before any `place_order`, always call `calculate_position_size` (`accountId`, `symbol`, `entryPrice`, `stopLossPrice`) and skip the trade if `meetsMinOrder` is `false`.

4. **Apply NO-OP Rule (Anti-Overtrading, Not Blind):**
   - If there is no new market/position data, no newly closed trade, and no material change required to any active plan or watchlist:
     - **Do NOT modify any file or create a commit.**
     - Output a concise, scannable telemetry + If–Then plan (no essays; keep blank lines between sections):
       ```text
       NO-OP | open=<n> · closed24h=<n> · drafts=<n> · latestSignal=<iso|none>
       MODE: dryRun=<bool> · demoOnly=<bool> · paused=<bool>

       REASON: <1-line factual reason>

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
     - Only call `place_order` / `update_sl_tp` / `close_position` / `cancel_order` on **Demo** accounts when the **Hard Gate** passes and the 5-point confluence score in `memory/trading-style.md` is **Tier A (`4–5/5`, `1.0×` risk)** or **Tier B (`3/5`, `0.5×` risk)**, after verifying `get_macro_context`, `get_market_snapshot`, and `calculate_position_size` (`meetsMinOrder: true`).
     - Also scan core focus pairs (`BTCUSDT`, `ETHUSDT`, `XAUTUSDT` — skip `XAUTUSDT` new entries on weekends) during the active London–NY session (`14:00–23:00 WIB`), even if no new Discord signal arrived.
     - Never open a trade without a physical Stop Loss. Never widen SL away from entry.
     - **Bybit Proxy / MCP Timeout Gotcha (2026-12-31):** Jika `place_order` timeout (`curl: (28)`), **jangan langsung retry** — tunggu ~15–20s lalu cek `get_account_balance` (`totalBalance` / `unrealizedPnl` — saat propagasi singkat `openPositionsCount` bisa sempat `0` sebelum muncul) dan `get_open_orders`.
     - **Bybit `update_sl_tp` `not modified` Gotcha (2026-12-31):** Jika SL sudah aktif di exchange lalu ingin memasang/mengubah `newTp`, `update_sl_tp` memanggil `trading-stop` lebih dulu dan gagal `not modified` bila `newSl === currentSl` — kencangkan `newSl` sebesar 1 tick (`tickSz`, searah profit/entry) agar `newTp` ikut terpasang.
   - For newly closed positions, follow `.agents/skills/close-trade-eval/SKILL.md`.

6. **Sync & Guardrails:**
   - **Real event sync (VM ↔ GitHub ↔ VPS):** When `memory/` changes on a real event (never on `NO-OP`), **always sync to the VPS via MCP first** (`upsert_position_plan`, `archive_closed_trade`, `append_lesson_learned`, `update_watchlist`), then sync the changed file(s) to GitHub `main`. (If `update_watchlist` returns `Unknown tool` before VPS restart, fall back to GitHub → VPS pull.)
   - **Primary Push Method (try once):**
     ```bash
     git add memory/ && git commit -m "chore(memory): <ringkasan>"
     gh auth status >/dev/null 2>&1 && git -c http.version=HTTP/1.1 push origin main
     ```
   - **Fallback Saat `git push` Gagal (`HTTP 403` / `send-pack: unexpected disconnect`):**
     - **Akar masalah (terverifikasi 2026-12-30):** Plugin GitHub di Remote VM **sudah punya izin `push: true` / `admin: true`**, tetapi credential proxy memutus `POST /git-receive-pack` pada `git push` (bahkan dengan `HTTP/1.1` maupun setelah retry `git fetch`). **Jangan minta/pakai PAT manual** — gunakan GitHub REST API via `gh api` (terbukti tembus langsung).
     - **Cara 1 — Create/Update File via `gh api` Contents API (Recommended, tanpa PAT tambahan):**
       ```bash
       python3 -c '
       import base64, json, subprocess

       path = "memory/watchlist.md"  # ganti dengan file yang diubah
       msg = "chore(memory): <ringkasan>"
       meta_res = subprocess.run(["gh", "api", f"repos/adityacaturputra/copytrade/contents/{path}"], text=True, capture_output=True)
       payload = {
           "message": msg,
           "content": base64.b64encode(open(path, "rb").read()).decode("ascii"),
           "branch": "main",
       }
       if meta_res.returncode == 0:  # sertakan sha jika file sudah ada (update)
           payload["sha"] = json.loads(meta_res.stdout)["sha"]
       res = subprocess.run(
           ["gh", "api", "-X", "PUT", f"repos/adityacaturputra/copytrade/contents/{path}", "--input", "-"],
           input=json.dumps(payload), text=True, capture_output=True,
       )
       assert res.returncode == 0, res.stderr
       print("PUSHED:", json.loads(res.stdout)["commit"]["sha"][:7])
       '
       git fetch origin && git reset --hard origin/main
       ```
     - **Cara 2 — Hapus File via `gh api` (mis. arsip `memory/plans/<id>.md` setelah dipindah ke `journal/`):**
       Kirim `DELETE repos/adityacaturputra/copytrade/contents/<path>` dengan JSON `{"message": "...", "sha": "<blob_sha>", "branch": "main"}` lalu `git fetch origin && git reset --hard origin/main`.
     - **Cara 3 — Multi-File Atomic Commit via `gh api` Git Data API (jika `PUT` satu per satu kurang cocok / butuh 1 commit bersih):**
       Buat blob (`POST /git/blobs`), ambil base tree (`GET /git/ref/heads/main` → `GET /git/commits/<sha>`), buat tree baru (`POST /git/trees` dengan `base_tree`), buat commit (`POST /git/commits`), lalu update ref (`PATCH /git/refs/heads/main`). Akhiri dengan `git fetch origin && git reset --hard origin/main`.
     - **Cara 4 — Cek Diagnosis (jika `gh api` juga gagal):**
       - Jalankan `gh api repos/adityacaturputra/copytrade --jq '{default_branch, permissions}'` untuk memastikan `permissions.push == true`.
       - Jika `gh api` mengembalikan `401`/`Bad credentials` atau tidak login, minta user reconnect plugin GitHub (jangan jalankan `gh auth login` interaktif di VM).
       - Jika **hanya** `git push` yang `403` tapi `gh api` `200`, langsung gunakan **Cara 1 / 2 / 3** di atas.
     - **Aturan Wajib (Next Thread):** Jangan berhenti di error pertama atau bilang "tidak bisa push". Coba semua opsi aman secara berurutan (**Primary `HTTP/1.1` → Cara 1 → Cara 2 → Cara 3 → Cara 4**) sampai berhasil; jika menemukan cara kerja baru, **langsung catat kembali di file `.md` ini**.
   - **Keamanan & Guardrails:**
     - **Jangan pernah** menulis/meminta raw PAT di chat atau file repo. Plugin GitHub bawaan sudah aman untuk `gh api`.
     - **Jangan pernah** mencetak `GIT_CURL_VERBOSE=1`, token, API key, atau isi `.env*`.
     - Only modify files inside `memory/`. Never edit or auto-commit `shared/`, `server/`, `client/`, or `mcp/` during automated reviews.

