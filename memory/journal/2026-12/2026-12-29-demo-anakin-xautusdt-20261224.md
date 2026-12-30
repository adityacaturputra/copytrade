# Position Plan: XAUTUSDT (SHORT — Demo)

- **Position ID:** `demo-anakin-xautusdt-20261224`
- **Account:** `Anakin - Bybit - Demo` (`6a066a08763cfecd3cfc049f`, `DEMO_ONLY`)
- **Symbol / Side:** `XAUTUSDT` / **SHORT** (`SELL`)
- **Sumber:** Autonomous Core Pair Scan (London–NY overlap)
- **Skor Konfluensi:** `5/5 — Tier A+ (1.0× risk)`
- **Opened (WIB):** `2026-12-24 18:08 WIB` (`2026-12-24T11:08:00Z`)
- **Order IDs:** Entry `1867b57f-6fe1-498c-b4e1-9ff9b247e339` · SL `286313d5-92ce-4117-9fa9-68df59717d20` (`position-sl:XAUTUSDT:0`) · TP `af99ba4d-454a-48f7-b495-2284d5360bcb`
- **Entry / Size / Leverage:** `3628.27` / `0.4 XAUT` (~`$1,451.30` notional, `25.41 USDT` margin) / `59×` (risiko `~$10.29` ≈ `10.3%` saldo Demo)
- **Current SL / TP:** SL `3624.28` (BEP + fee buffer; initial SL `3654.00`, `liqPrice 3662.29`) · TP `3555.00` (`~2.85R`, di atas D1 double bottom `3554.36`)

## Entry Thesis
W1 dan D1 berada pada struktur bearish (lower highs/lower lows; W1 RSI `36.38`, D1 MACD negatif). Harga memantul ke zona H4 Bearish OB / Supply (`3630.94–3651.83`) dengan H4 Stoch `92.5` overbought, lalu menyapu high `06:00Z` (`3643.01` → `3643.13` pada H1 `09:00Z`) sebelum ditutup bearish H1 CHoCH di `3628.26` (`10:00Z`, Stoch H1 cross turun dari `>80`) dan retest rejection M15 di `3630.94`.

## Counter-Thesis (Risiko Gagal)
Double bottom D1 di `3554.36–3554.60` dan breakout H4 di atas `3615` dapat menjadikan penurunan ke `3615–3620` hanya sebagai retest bullish sebelum harga melanjutkan reli menembus supply `3651.83`.

## Manajemen Posisi
- **BEP / Tighten Trigger:** BEP aktif di `3624.28` (tercapai setelah H1 close di bawah `3590.00` / low `3571.29`). Pertimbangkan tighten SL ke atas `3605.00` hanya jika H1/H4 close bersih di bawah `3571.29`.
- **Invalidation:** H1/H4 close di atas `3651.83` (H4 swing high) atau SL BEP `3624.28` tersentuh. (Dilarang memperlebar SL.)

## Revision Log
- `2026-12-24 18:08 WIB`: Posisi SHORT dibuka via Market (`3628.27`, `0.4 XAUT`, `59×`). SL fisik `3654.00` & TP `3555.00` terpasang dan terverifikasi aktif di Bybit Demo (`openPositionsCount: 1`).
- `2026-12-28 14:05 WIB`: Sinkronisasi live Bybit Demo — SL terverifikasi aktif di BEP `3624.28` (diperbarui `10:06 WIB`, order `286313d5-92ce-4117-9fa9-68df59717d20`) & TP `3555.00` tetap aktif. Posisi masih berjalan (`markPrice 3590.04`, uPnL `+$15.29`); tidak ada entry baru.
- `2026-12-29`: TP `3555.00` tercapai pada candle H4 `2026-12-29T12:00:00Z` (low `3549.10`, close `3552.47`; lanjut ke `3522.69`). Saldo `Anakin - Bybit - Demo` naik menjadi `$129.1252 USDT` (`openPositionsCount: 0`).

## Evaluasi Penutupan
- **Hasil:** Net PnL `+$29.13` (`~$100.00` → `$129.1252 USDT`; gross `+$29.31` di TP `3555.00`, dikurangi `~$0.18` biaya/funding) · **`+2.85R`** (gross `73.27 / 25.73`; net `~+2.83R`).
- **Kepatuhan `trading-style.md`:** `Ya` — Mematuhi Hard Gate (SL fisik terpasang saat entry, invalidation & Counter-Thesis jelas, konfirmasi close H1 + M15 rejection), skor `5/5 — Tier A+`, BEP aktif di `3624.28` sesuai rencana, dan TP realistis di depan D1 double bottom `3554.36`.
- **Apakah `Counter-Thesis` terjadi?** `Tidak` — Harga sempat memantul di `3571–3610` tetapi gagal menembus `3615` / supply `3651.83`, lalu menembus TP `3555.00`.
