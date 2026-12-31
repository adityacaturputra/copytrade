# Lessons Learned (Compound Engineering)

> **Anti-bloat rule:** Pertahankan bagian *active rules* tetap ringkas (**≤ 20 aturan teratas**). Gabungkan atau arsipkan aturan lama yang sudah jadi kebiasaan atau redundan.

| Tanggal | Tag | Kesalahan / Pola | Aturan Pre-Trade Baru |
| :--- | :--- | :--- | :--- |
| *(YYYY-MM-DD)* | `#EXAMPLE` | *(Contoh: entry saat candle impulsif tanpa konfirmasi close H1)* | *(Tunggu close candle H1 + retest zona)* |
| 2026-12-29 | `#HOLD_BEP` | Konsolidasi low-volume saat libur/akhir pekan sempat menguji area BEP sebelum likuiditas London-NY mendorong breakdown ke TP (+2.85R). | Setelah SL aman di BEP dan invalidasi HTF belum ditembus, biarkan posisi berjalan menuju TP dan hindari cut early akibat noise volume tipis. |
| 2026-12-29 | `#TP-PLACEMENT` | Menempatkan TP sedikit di depan D1 double bottom (3555.00 vs 3554.36) setelah sweep supply H4 + H1 CHoCH mengamankan fill +2.85R penuh tanpa tersangkut rebound. | Untuk setup Tier A dengan target liquidity pool HTF, pasang TP 0.5–1 pt di depan level double top/bottom dan kunci BEP setelah struktur H1 terkonfirmasi. |
| 2026-12-31 | `#SWEEP-REVERSAL` | Short XAUTUSDT (3550.55) setelah D1 sweep low (3505.78 < 3508.77) + D1 Stoch <20 bullish cross dan H4 membentuk Higher Low (3539.01) berujung short-squeeze di NY open (3578.73, -1.00R). | Hindari counter-momentum short tepat setelah D1 liquidity sweep + Stoch <20 bullish cross bila H4 membentuk Higher Low; tunggu break struktur HL sebelum entry. |
