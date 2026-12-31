# Active Watchlist (Pre-Trade / Menunggu Konfirmasi)

> **Aturan:** Maksimal **3 kandidat aktif** agar tetap fokus dan anti-bloat.
> - Hanya ubah file ini saat ada **kandidat baru**, **perubahan fase** (mis. *menunggu IDM sweep* → *sweep terjadi, tunggu close H1*), atau **expired/dibatalkan**.
> - **Wajib TTL:** Setiap kandidat wajib punya batas waktu (`expireAt`, mis. 4–6 jam). Jika lewat dan tidak confirm → hapus dari tabel.
> - Begitu posisi benar-benar terbuka, pindahkan konteksnya ke `memory/plans/<position_id>.md`.

| Symbol / Bias | Sumber | Status / Fase | If–Then Trigger | Invalidation | Expire (WIB) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| XRPUSDT / LONG (butuh CHoCH) | Discord `dreimanntrader` (`msg 1588162638766940200`, `18:51 WIB`) | Wick H1 `14:00Z` menyentuh batas atas POI `0.7476` (close `0.7510`); tunggu sweep/hold `0.7395–0.7500` & H1 bullish CHoCH | Masuk `0.7395–0.7500` + sweep/hold `0.7390` + H1 bullish CHoCH close (`SL < 0.7340`) | H1/H4 close `< 0.7348` atau tidak confirm hingga expire | `2027-01-01 02:00 WIB` |
| BTCUSDT / LONG | Autonomous Core Scan (`19:07 WIB`) | Wick H1 `14:00Z` retest zona `50000–50680` (low `50433.3`, close bearish `50712.8`); tunggu M15 rejection + H1 bullish close | Hold `50000–50680` + M15 rejection + H1 bullish close (`SL < 49500`) | H4 close `< 49800` (gagal bertahan di atas breakout base) | `2027-01-01 02:00 WIB` |
