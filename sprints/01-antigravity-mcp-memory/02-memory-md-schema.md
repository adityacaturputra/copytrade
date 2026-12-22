# 02 — Skema Externalized Memory (`.md`)

Tujuan: memisahkan **otak & ingatan bot** dari chat history LLM. Semua state aktif disimpan di file `.md` **lokal** dulu supaya cepat, bisa diedit manual, dan tidak memicu spam commit GitHub.

---

## 1. Usulan Struktur Folder Memory

```text
memory/                          # (dibuat saat Phase 2)
├── trading-style.md             # Konstitusi trading pribadi Aditya (setup, invalidation, max risk, sesi aktif)
├── lessons-learned.md           # Daftar aturan hasil Compound Engineering (ringkas, diprioritaskan di briefing)
├── plans/
│   └── <position_id>.md         # Plan aktif per posisi terbuka (1 file = 1 ID)
└── journal/
    └── YYYY-MM/
        └── <YYYY-MM-DD>-<id>.md # Arsip trade yang sudah closed + hasil evaluasi
```

---

## 2. Template `trading-style.md`

```markdown
# Personal Trading Style

- **Instrumen / Pair Fokus:** (isi)
- **Timeframe Utama:** H1 / H4 / Swing (isi)
- **Sesi Aktif:** (contoh: London–NY overlap)
- **Maks. Risiko per Trade:** (contoh: 1% equity)
- **Maks. Posisi Terbuka:** (contoh: 2–3 posisi)
- **Setup Valid (Entry Checklist):**
  1. ...
  2. ...
- **Aturan Invalidation & Keluar:**
  - ...
- **Pantangan / Trigger Overtrading:**
  - ...
```

---

## 3. Template `plans/<position_id>.md`

```markdown
# Position Plan — `<position_id>`

- **Symbol / Side:** BTCUSDT LONG
- **Opened:** YYYY-MM-DD HH:MM WIB
- **Entry / Size / Leverage:** ...
- **SL / TP Saat Ini:** SL ... | TP ...
- **Thesis Masuk:** 1–2 kalimat alasan teknikal/signal.
- **Counter-Thesis (Risiko Gagal):** 1 kalimat skenario utama yang bisa menggagalkan trade ini.
- **Trigger Geser SL ke BEP / Tighten:** ...
- **Invalidation (Alasan Cut Early):** ...

## Evaluasi Saat Closed *(diisi oleh `archive_closed_trade`)*
- **Hasil:** PnL `$` ... | **`R-multiple`:** ...R
- **Kepatuhan `trading-style.md`:** Ya / Tidak (alasan singkat jika tidak)

## Log Revisi
- `YYYY-MM-DD HH:MM WIB` — Dibuat saat open / revisi plan.
```

---

## 4. Template `lessons-learned.md`

```markdown
# Lessons Learned (Compound Engineering)

| Tanggal | ID / Tag | Kesalahan / Pola | Aturan Pre-Trade Baru |
| :--- | :--- | :--- | :--- |
| YYYY-MM-DD | `#FOMO` | Contoh: masuk saat candle impulsif tanpa konfirmasi close H1 | Tunggu close candle H1 + retest zona |
```

> **Anti-bloat rule:** Pertahankan bagian *active rules* di `lessons-learned.md` tetap ringkas (≤ 20 aturan teratas) supaya `get_hourly_briefing` tidak memboroskan context window.
