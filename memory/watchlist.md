# Active Watchlist (Pre-Trade / Menunggu Konfirmasi)

> **Aturan:** Maksimal **3 kandidat aktif** agar tetap fokus dan anti-bloat.
> - Hanya ubah file ini saat ada **kandidat baru**, **perubahan fase** (mis. *menunggu IDM sweep* → *sweep terjadi, tunggu close H1*), atau **expired/dibatalkan**.
> - **Wajib TTL:** Setiap kandidat wajib punya batas waktu (`expireAt`, mis. 4–6 jam). Jika lewat dan tidak confirm → hapus dari tabel.
> - Begitu posisi benar-benar terbuka, pindahkan konteksnya ke `memory/plans/<position_id>.md`.

| Symbol / Bias | Sumber | Status / Fase | If–Then Trigger | Invalidation | Expire (WIB) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| XRPUSDT / LONG (butuh CHoCH) | Discord `dreimanntrader` (`msg 1588162638766940200`, `18:51 WIB`) | Harga `0.7578` di atas H4 demand internal `0.7395–0.7500`; tunggu retrace ke POI | Masuk `0.7395–0.7500` + sweep/hold `0.7390` + H1 bullish CHoCH close (`SL < 0.7340`) | H1/H4 close `< 0.7348` atau tidak confirm hingga expire | `2026-12-31 23:55 WIB` |
| BTCUSDT / LONG | Autonomous Core Scan (`19:07 WIB`) | Pullback pasca breakout `51711.7` (harga `50979.5`, H1 MACD cross turun); tunggu retest base `50000–50680` | Retest `50000–50680` + M15 rejection + H1 bullish close (`SL < 49500`) | H4 close `< 49800` (gagal bertahan di atas breakout base) | `2026-12-31 23:55 WIB` |
