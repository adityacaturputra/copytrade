# 04 — Keamanan, Secrets & Kebijakan Git Sync

---

## 1. Secrets Hygiene (Zero-Leak)
- **Zero External LLM API Key:** Proses reasoning ditangani langsung oleh Antigravity — MCP server dan script automasi tidak perlu (dan tidak boleh mengandalkan) API key LLM berbayar terpisah.
- **Dilarang keras** menulis API key exchange, passphrase, webhook URL, atau token GitHub di dalam file `.md`, prompt automation, maupun commit git.
- Untuk operasi ber-token dari agent/CLI, gunakan mekanisme aman yang sudah disiapkan (`../personal-vault/tools/vault-exec.py` atau `.env` lokal yang masuk `.gitignore`).
- Buat API key exchange khusus bot dengan prinsip **least privilege**:
  - Enable: *Read* + *Futures/Spot Trading* (sesuai kebutuhan)
  - **Disable:** *Withdrawal* (wajib mati)
  - Aktifkan IP whitelist jika memungkinkan.

---

## 2. Safety & Circuit Breaker
- **SL/TP fisik wajib selalu aktif di exchange.** Jika laptop mati, MCP error, atau kuota AI habis, posisi tetap terlindungi di server exchange.
- **Kill Switch:** sediakan env flag sederhana `TRADING_PAUSED=true` atau file flag `memory/PAUSE` — bila aktif, seluruh write tool langsung menolak eksekusi.
- **Paper Trading First:** validasi seluruh alur MCP + `.md` memory di adapter paper trading / ukuran minimum sebelum memakai modal utama.

---

## 3. Kebijakan Sinkronisasi Git (Anti-Spam Commit)
- **Hot state (local only):** `memory/plans/<position_id>.md` dan log sementara diperbarui di disk lokal (tidak auto-commit tiap jam).
- **Cold archive (Git commit):** push ke GitHub hanya saat:
  1. Ada posisi yang baru closed & selesai dievaluasi, atau
  2. Ringkasan harian (1×/hari), atau
  3. Perubahan manual pada `trading-style.md` / `lessons-learned.md`.
- **No auto-push tanpa izin eksplisit** selama tahap eksperimen.
