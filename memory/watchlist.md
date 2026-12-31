# Active Watchlist (Pre-Trade / Menunggu Konfirmasi)

> **Aturan:** Maksimal **3 kandidat aktif** agar tetap fokus dan anti-bloat.
> - Hanya ubah file ini saat ada **kandidat baru**, **perubahan fase** (mis. *menunggu IDM sweep* → *sweep terjadi, tunggu close H1*), atau **expired/dibatalkan**.
> - **Wajib TTL:** Setiap kandidat wajib punya batas waktu (`expireAt`, mis. 4–6 jam). Jika lewat dan tidak confirm → hapus dari tabel.
> - Begitu posisi benar-benar terbuka, pindahkan konteksnya ke `memory/plans/<position_id>.md`.

| Symbol / Bias | Sumber | Status / Fase | If–Then Trigger | Invalidation | Expire (WIB) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| XRPUSDT / LONG (butuh CHoCH) | Discord `dreimanntrader` (`msg 1588162638766940200`, `18:51 WIB`) | H1 `15:00Z` & H4 `12:00Z` tutup bearish di `0.7439` (low `0.7425`, masuk POI `0.7395–0.7500`); masih tunggu sweep `0.7390` & H1 bullish CHoCH | Masuk `0.7395–0.7500` + sweep/hold `0.7390` + H1 bullish CHoCH close (`SL < 0.7340`) | H1/H4 close `< 0.7348` atau tidak confirm hingga expire | `2027-01-01 02:00 WIB` |
