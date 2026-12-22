# 03 — Rencana Antigravity Automations & Permissions

Dokumen ini memetakan cara menjalankan agent secara terjadwal via **Antigravity `/automation`** tanpa bottleneck web UI dan tanpa risiko overtrading.

---

## 1. Perbandingan Jadwal (Rekomendasi)

| Mode | Cron (`CRON_TZ=Asia/Jakarta`) | Kapan Dipakai | Catatan |
| :--- | :--- | :--- | :--- |
| **Hourly Review** *(Default Awal)* | `0 * * * *` | Evaluasi H1, trailing SL ke BEP, cek posisi aktif | Jauh lebih sehat dari 10 menitan; minim noise & irit kuota |
| **Event-Driven Pre-Check** *(Target Ideal)* | Script deterministik lokal cek kondisi dulu | Saat ingin respons lebih cepat tanpa buang token saat sideways | LLM hanya dipanggil kalau ada event/level harga tersentuh |
| **Daily Journal Sync** | `0 22 * * *` | Rekap trade closed hari ini, update `lessons-learned.md`, ringkas performa | Cocok untuk review harian & sync Git |

> **Hindari polling LLM per 10 menit** (144 run/hari): rawan bias *overtrading*, boros kuota, dan tidak perlu untuk strategi H1/swing.

---

## 2. Desain Conversation Mode
- **Rekomendasi default:** *Fresh conversation* tiap run (tanpa `--reuse-conversation`) — setiap run selalu bersih dan membaca sumber kebenaran terbaru dari `get_hourly_briefing` + file `.md` lokal.
- **No-op rule di prompt:** Jika tidak ada posisi baru, tidak ada perubahan struktur, dan SL/TP masih sesuai plan, **jangan panggil tool write** dan cukup output 1 baris status `NO-OP`.

---

## 3. Tahapan Izin (`agent_permissions`)

### Tahap A — Read-Only / Dry-Run (Wajib 2–3 Hari Pertama)
- Allow: `get_hourly_briefing`, `get_position_detail`, `upsert_position_plan`, `append_lesson_learned`
- Deny: `place_order`, `update_sl_tp`, `close_position` (atau aktifkan `DRY_RUN=true`)
- Tujuan: ukur konsumsi kuota, validasi kualitas reasoning, pastikan tidak ada loop tool call yang boros.

### Tahap B — Semi-Auto Management (Setelah Tahap A Stabil)
- Allow: seluruh Tahap A + `update_sl_tp` (dengan hardcoded guardrail ketat) + `close_position` *(opsional)*
- Evaluasi `place_order` baru menyusul setelah riwayat paper/semi-auto konsisten.

---

## 4. Verifikasi Sebelum Enable
- [ ] Run test manual 1× via `/automation` untuk merekam izin tool yang tepat
- [ ] Pastikan `DRY_RUN` sesuai tahap (A vs B)
- [ ] Pastikan *Connect account* aktif jika ingin tetap jalan saat laptop offline
- [ ] Cek log 24 jam pertama: apakah ada `NO-OP` bersih dan tidak ada retry berulang
