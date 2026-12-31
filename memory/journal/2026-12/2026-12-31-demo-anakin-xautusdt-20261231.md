# Position Plan: XAUTUSDT (SHORT — Demo)

- **Position ID:** `demo-anakin-xautusdt-20261231`
- **Account:** `Anakin - Bybit - Demo` (`6a066a08763cfecd3cfc049f`, `DEMO_ONLY`)
- **Symbol / Side:** `XAUTUSDT` / **SHORT** (`SELL`)
- **Sumber:** Autonomous Core Pair Scan (London–NY overlap)
- **Skor Konfluensi:** `5/5 — Tier A+ (1.0× risk)`
- **Opened (WIB):** `2026-12-31 15:07 WIB` (`2026-12-31T08:07Z`)
- **Order IDs:** SL `af7a9bac-ad08-451f-bdf1-fabd07fc6836` (`position-sl:XAUTUSDT:0`) · TP `644f8c27-ecf9-4aaf-879a-b5c908fb88e8`
- **Entry / Size / Leverage:** `3550.55` / `0.559 XAUT` (~`$1,984.76` notional, `$34.19` margin) / `60×` (`isolated`, `liqPrice 3577.52`, risiko `~$13.10` ≈ `10.1%` saldo Demo)
- **Current SL / TP:** SL `3573.99` (initial `3574.00`, dikencangkan 1 tick saat attach TP) · TP `3506.50` (`~1.88R`, `0.72 pt` di depan swing low D1/H4 `3505.78`)

## Entry Thesis
W1 dan D1 berada dalam struktur bearish (W1 `RSI 34.26`, D1 `RSI 39.04`, MACD negatif keduanya) setelah breakdown double bottom D1 `3554.36–3554.60` pada `2026-12-29/30` hingga `3505.78`. Harga memantul ke zona S&R flip D1 (`3554.36–3563.77`) / H4 Bearish OB (`3541.73–3563.77`), menyapu likuiditas `3568.00` hingga `3569.99`, lalu H4 `04:00Z` dan H1 `07:00Z` (`15:00 WIB`, volume London open) ditutup bearish di `3553.64` dengan H1 Stoch bearish (`76.19 < 81.45` dari area `>80`).

## Counter-Thesis (Risiko Gagal)
Sweep low `3505.78` diikuti reli kuat `00:00Z` (`+46.28`) dapat berlanjut sebagai reversal bullish jika pembeli merebut kembali `3563.77` dan menembus swing high `3569.99` pada close H1/H4.

## Manajemen Posisi
- **BEP / Tighten Trigger:** Geser SL ke BEP (`3546.50`, di bawah `breakEvenPrice 3546.65` + fee buffer) setelah H1 close bersih di bawah `3530.00` (atau mencapai `~+1.0R`).
- **Invalidation:** H1/H4 close di atas `3569.99` atau SL `3573.99` tersentuh. (Dilarang memperlebar SL.)

## Revision Log
- `2026-12-31 15:07 WIB`: Posisi SHORT dibuka via Market (`3550.55`, `0.559 XAUT`, `60×`, `isolated`). `place_order` sempat timeout HTTP `60s`, terverifikasi live via `get_account_balance` dengan SL fisik `3574.00` (`af7a9bac-ad08-451f-bdf1-fabd07fc6836`).
- `2026-12-31 15:12 WIB`: TP fisik `3506.50` (`644f8c27-ecf9-4aaf-879a-b5c908fb88e8`) terpasang via `update_sl_tp` (SL dikencangkan 1 tick ke `3573.99` agar tidak terkena `not modified`).

- `2026-12-31 21:05–22:02 WIB` (`14:00Z–15:02Z`): SL fisik `3573.99` tersentuh saat candle H1 `14:00Z` menembus hingga `3578.73` (`tickerPrice 3576.42`, `openPositionsCount: 0`). Saldo `Anakin - Bybit - Demo` turun dari `$129.1252` menjadi `$113.4416 USDT`. Order TP yatim `644f8c27-ecf9-4aaf-879a-b5c908fb88e8` (`3506.50`, `Untriggered`) dibatalkan via `cancel_order` (`openOrders: []`).

## Evaluasi Penutupan
- **Hasil:** Net PnL `-$15.68` (`$129.1252` → `$113.4416 USDT`; gross SL hit `-$13.10` di `3573.99`, ditambah `~$2.58` fee taker & funding) · **`-1.00R`** (SL price; net `-1.20R`).
- **Kepatuhan `trading-style.md`:** `Ya` — Hard Gate (SL fisik, invalidation, Counter-Thesis, close H1) dan manajemen risiko terpenuhi; tidak memperlebar SL saat harga menembus `3569.99`.
- **Apakah `Counter-Thesis` terjadi?** `Ya` — Pembeli merebut kembali `3563.77` dan menembus swing high `3569.99` pada sesi NY (`14:00Z`, high `3578.73`), memicu SL `3573.99`.
