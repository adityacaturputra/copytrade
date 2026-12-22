# Sprint 01 — Antigravity-Native MCP & Externalized Markdown Memory

> **Status:** 🟡 Discovery / Planning (22 Des 2026) → **Full Sprint mulai Januari 2027**
> **Tujuan:** Meng-upgrade layer agentic `copytrade` supaya **Antigravity yang jadi otak/reasoning layer** (tanpa memanggil LLM API key eksternal dari dalam backend `copytrade`) lewat **Antigravity Automations + MCP Server deterministik** dengan memori persisten berbasis **file `.md` lokal** (bukan mengandalkan chat history atau commit GitHub API tiap 10 menit).

---

## Kenapa Arsitektur Ini?

| Komponen | Peran | Alasan |
| :--- | :--- | :--- |
| **MCP Server (wrapper)** | Expose tools read/write ke exchange & MongoDB yang sudah ada di `shared/` | Reuse `ExchangeFactory`, risk settings, dan existing tooling tanpa duplikasi logic |
| **Local `.md` Memory** | Menyimpan `trading-style.md`, plan per `position_id`, dan `lessons-learned.md` | Mudah dibaca/diedit manusia, anti context bloat, tidak spam commit ke GitHub |
| **Hardcoded Guardrails** | Validasi risiko langsung di kode MCP (max risk, wajib SL fisik, larang geser SL menjauh) | LLM tidak bisa merusak akun meski halusinasi |
| **Antigravity Automations** | Cron terjadwal (`CRON_TZ=Asia/Jakarta`) + scoped `agent_permissions` | Bisa jalan *unattended* dengan whitelist tool spesifik, bukan approval manual UI web |

## Peta Dokumen Sprint

| File | Isi Utama |
| :--- | :--- |
| [`01-mcp-server-plan.md`](01-mcp-server-plan.md) | Audit tooling eksisting, desain coarse-grained MCP tools (`get_hourly_briefing`), & guardrail di level kode |
| [`02-memory-md-schema.md`](02-memory-md-schema.md) | Struktur folder & template `.md` untuk gaya trading, plan posisi aktif by ID, dan *compound* `lessons-learned` |
| [`03-automation-schedule.md`](03-automation-schedule.md) | Strategi jadwal (hourly / event-driven), scoped `agent_permissions`, & transisi *read-only → live* |
| [`04-secrets-and-safety.md`](04-secrets-and-safety.md) | Aturan secret (`vault-exec.py` / env terisolasi), paper trading gate, circuit breaker, & kebijakan Git sync |

## Roadmap Tahapan

- [ ] **Phase 0 — Fondasi (Des 2026, ringan ≤ 1 jam):** Lengkapi isi *Personal Trading Style* & top 5 kesalahan trading lampau (dipakai di `02-memory-md-schema.md`).
- [ ] **Phase 1 — Audit & Reuse (Jan W1):** Inventarisasi tool calling & MCP eksisting di `shared/` dan `server/` — pisahkan mana yang langsung dibungkus ulang vs di-refactor.
- [ ] **Phase 2 — MCP Server + Guardrails (Jan W2):** Bungkus tool coarse-grained + hard risk validation + local `.md` read/write tools.
- [ ] **Phase 3 — Dry-Run / Read-Only (Jan W3):** Jalankan Antigravity `/automation` mode analisa + catat plan `.md` selama 2–3 hari untuk cek stabilitas & konsumsi kuota.
- [ ] **Phase 4 — Paper / Small-Size Live (Jan W4+):** Aktifkan eksekusi dengan SL/TP fisik wajib di exchange + daily summary push ke Git.
