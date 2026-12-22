# 01 — Rencana MCP Server & Hardcoded Guardrails

Fokus dokumen ini: **memanfaatkan ulang tooling yang sudah ada** di monorepo `copytrade` (`shared/`, `server/`) lalu membungkusnya jadi MCP tools yang **100% deterministik**, **hemat token (coarse-grained)**, dan **aman secara kode**.

> **Prinsip Utama (Zero External LLM API):** Seluruh proses *thinking* / reasoning dilakukan oleh **Antigravity** (bukan lewat API key OpenAI/Anthropic/Gemini di dalam kode `copytrade`). MCP server murni bertugas sebagai penyedia data, memori `.md`, guardrail risiko, dan eksekutor order.

---

## 1. Audit Tooling Eksisting (Selesai — 22 Des 2026)

Seluruh domain utama **sudah tersedia** di `shared/src/` dan `server/src/lib/agent/tooling/` — Phase 2 cukup **membungkus ulang (coarse-grained)** tanpa duplikasi logic:

| Domain Eksisting (`copytrade`) | Status Audit | Lokasi File & Tool Eksisting | Catatan Reuse untuk MCP |
| :--- | :--- | :--- | :--- |
| `account_market` (balance, open/closed positions, ticker/candles) | ✅ Audited | `tooling/account-market-implementations.ts` + `shared/src/lib/exchange/ExchangeFactory.ts` (`binance`, `bybit`, `okx`, `mexc`, `metatrader`, `paper`) | Gabung ke `get_hourly_briefing` + `PortfolioContext` |
| `signal_sources` (Discord & Telegram messages) | ✅ Audited | `tooling/source-implementations.ts` + `shared/src/lib/source/discord/index.ts` (`bot` / `user` token, dedup `processedMessageIds`) + MongoDB `DiscordSource`, `ProcessedMessage` | Tool siap pakai: `get_signal_sources`, `get_discord_sources`, `get_telegram_sources`, `check_source_health`, `fetch_source_messages`, `check_signal_now` |
| `drafts` (draft sinyal hasil parsing) | ✅ Audited | `tooling/drafts-implementations.ts` + `routes/drafts.ts` + MongoDB `DraftTrade` | Sertakan ringkasan draft `pending` di `get_hourly_briefing` |
| `settings_risk` (max risk, max positions, leverage, max size, dll.) | ✅ Audited | `shared/src/lib/risk/index.ts`, `shared/src/lib/risk/calc.ts`, `tooling/logs-settings-implementations.ts` + MongoDB `RiskSettings`, `Account`, `SignalConfig` | **Read-only** untuk AI; 3-level override: `global` → `account` → `source_chat` (`channelConfigs[].riskOverrides`). Field kunci: `riskPerTradePercent`, `maxRiskPerTradePercent`, `minLeverage`/`maxLeverage`/`defaultLeverage`, `defaultRR`, `defaultPositionSize`, `skipNoSL`, `maxPositions`/`maxOpenPositions`, `maxDailyLossPercent`, `minPositionSizeUsdt`/`maxPositionSizeUsdt`, `trailingStopMode`, `tpCloseMode` (`equal`/`halving`), `autoRaiseMinOrder*`, `autoRaiseTpCount*` |
| `database_logs` (execution actions, errors, signals) | ✅ Audited | `tooling/logs-settings-implementations.ts` + MongoDB `TradeLog`, `Position`, `ProcessedMessage` | Tool siap pakai: `get_stats`, `get_recent_logs`, `get_recent_signals`, `get_all_positions_history`, `get_trading_mode` |
| `orders_trading`, `order_mgmt`, `position_ops` | ✅ Audited | `tooling/trading-implementations.ts`, `order-management-implementations.ts`, `position-ops-implementations.ts`, `position-protection.ts` | Wajib dibungkus hardcoded guardrail + `DRY_RUN=true` default sebelum diekspos ke AI |
| `action_auth` (verifikasi aksi mutating) | ✅ Audited | `server/src/lib/action-auth.ts` (`ACTION_PASSWORD` via header `x-action-password`) | **Jangan** taruh password di prompt/`Instructions` atau `.md` — injeksi via env var/header di konfigurasi MCP server saja |

### Alur Pengambilan Data (Cara Kerja Saat Briefing)
1. **Discord / Telegram Messages:** `DiscordSourceProvider.fetchMessages(config, fetchLimit=10, timeWindowHours, processedMessageIds)` (maks `fetchLimit=50`) menarik pesan dari `channelIds` aktif, lalu hasil parsing & statusnya tersimpan di MongoDB `ProcessedMessage` dan `DraftTrade`.
2. **Risk & Rules Aktif:** `getRiskConfig()` membaca `RiskSettings` (MongoDB) lalu menerapkan override berurutan `global` → `Account.riskOverrides` → `channelConfigs[].riskOverrides` per `channelId`.
3. **Posisi & Akun Live:** `ExchangeFactory` mengambil saldo & posisi aktif dari exchange terpilih (termasuk `paper`), disandingkan dengan `Position` di MongoDB.
4. **Memori `.md`:** Baca `memory/trading-style.md`, `memory/lessons-learned.md`, dan `memory/plans/*.md`.

---

## 2. Daftar MCP Tools Target

### A. Coarse-Grained Read (Hemat Kuota & Tool Calls)
| Tool | Input | Output Gabungan |
| :--- | :--- | :--- |
| `get_hourly_briefing` | `symbol?`, `timeframe?`, `accountId?`, `timeWindowHours?` | Saldo ringkas + **`PortfolioContext`** (total risiko terbuka % equity & bias arah LONG/SHORT) + effective `RiskConfig` (dari MongoDB `global → account → source_chat`) + semua open positions + recent closed (24j) + **pesan Discord/Telegram terbaru & draft `pending`** + snapshot candles + isi `trading-style.md` + active plans `.md` + top rules `lessons-learned.md` |
| `get_position_detail` | `position_id` | Detail posisi live dari exchange + riwayat action/order + isi `memory/plans/<position_id>.md` |

### B. Memory Tools (Local `.md` Read/Write)
| Tool | Fungsi | Aturan |
| :--- | :--- | :--- |
| `upsert_position_plan` | Simpan/update `memory/plans/<position_id>.md` | Hanya dipanggil saat ada posisi baru atau revisi plan nyata (*no-op* jika kondisi sama); wajib menyertakan `counter_thesis` (1 baris risiko gagal) |
| `archive_closed_trade` | Pindahkan plan closed → `memory/journal/YYYY-MM/` & append lesson baru | Catat **`R-multiple`**, status kepatuhan terhadap `trading-style.md`, dan ringkas 1 lesson baru |
| `append_lesson_learned` | Tambah entri singkat ke `memory/lessons-learned.md` | Maksimal 1–2 kalimat *root cause* + *concrete pre-trade rule* |

### C. Write / Execution Tools (Terkunci Guardrail)
| Tool | Aksi | Guardrail Wajib |
| :--- | :--- | :--- |
| `update_sl_tp` | Ubah SL/TP posisi terbuka | SL **tidak boleh kosong** dan **dilarang digeser menjauh dari entry** (hanya boleh lock profit / BEP / tighten risk) |
| `close_position` | Tutup posisi terbuka | Wajib menyertakan `reason` + log ke plan `.md` |
| `place_order` | Buka posisi baru *(Phase 4+)* | Wajib bawa SL fisik, patuhi `max_risk_per_trade`, `max_open_positions`, dan whitelist symbol |

---

## 3. Checklist Hardcoded Guardrails (Di Level Kode, Bukan Prompt)
- [ ] Reject `place_order` tanpa harga Stop Loss (`sl`) valid
- [ ] Reject `update_sl_tp` yang memperlebar jarak SL dari harga entry
- [ ] Reject order jika `open_positions >= MAX_OPEN_POSITIONS`
- [ ] Reject order jika estimasi loss > `MAX_RISK_PER_TRADE` atau `daily_loss >= MAX_DAILY_LOSS`
- [ ] Flag `DRY_RUN=true` default (return payload simulasi tanpa tembak exchange)
- [ ] Validasi idempotensi per candle / window agar tidak double-execute
- [ ] **Tidak memanggil LLM API eksternal** di dalam MCP server (zero dependency ke LLM API key)
