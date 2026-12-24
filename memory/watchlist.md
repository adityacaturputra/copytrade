# Active Watchlist (Pre-Trade / Menunggu Konfirmasi)

> **Aturan:** Maksimal **3 kandidat aktif** agar tetap fokus dan anti-bloat.
> - Hanya ubah file ini saat ada **kandidat baru**, **perubahan fase** (mis. *menunggu IDM sweep* → *sweep terjadi, tunggu close H1*), atau **expired/dibatalkan**.
> - **Wajib TTL:** Setiap kandidat wajib punya batas waktu (`expireAt`, mis. 4–6 jam). Jika lewat dan tidak confirm → hapus dari tabel.
> - Begitu posisi benar-benar terbuka, pindahkan konteksnya ke `memory/plans/<position_id>.md`.

| Symbol / Bias | Sumber | Status / Fase | If–Then Trigger | Invalidation | Expire (WIB) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `BTCUSDT` / Long (Pullback) or Short (Sweep) | Autonomous Scan | Extended (`48,177`, H1 RSI `70.09`, Stoch `88.7`) | **Long** jika pullback ke H1/H4 breakout base `47,100–47,550` + H1 bullish rejection; atau **Short** jika sweep `48,395–49,584` + H1 bearish CHoCH | H4 close `< 46,625` (untuk Long) | `2026-12-24 23:10 WIB` |
| `ETHUSDT` / Short (Sweep) or Long (Pullback) | Autonomous Scan | Mendekati resistance (`1,564.16`, H1 Stoch bearish cross `87.4/90.5`) | **Short** jika sweep D1/H4 high `1,584.35–1,589.49` + H1 bearish CHoCH; atau **Long** jika pullback ke `1,520–1,537` + H1 bullish close | H4 close `> 1,595` (untuk Short) | `2026-12-24 23:10 WIB` |
