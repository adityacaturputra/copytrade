# Active Watchlist (Pre-Trade / Menunggu Konfirmasi)

> **Aturan:** Maksimal **3 kandidat aktif** agar tetap fokus dan anti-bloat.
> - Hanya ubah file ini saat ada **kandidat baru**, **perubahan fase** (mis. *menunggu IDM sweep* → *sweep terjadi, tunggu close H1*), atau **expired/dibatalkan**.
> - **Wajib TTL:** Setiap kandidat wajib punya batas waktu (`expireAt`, mis. 4–6 jam). Jika lewat dan tidak confirm → hapus dari tabel.
> - Begitu posisi benar-benar terbuka, pindahkan konteksnya ke `memory/plans/<position_id>.md`.

| Symbol / Bias | Sumber | Status / Fase | If–Then Trigger | Invalidation | Expire (WIB) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| XAUTUSDT SHORT | Autonomous Core Pair Scan | Breakdown D1 double bottom 3554.36 ke 3522.69; bounce capai 3563.77 (H1 06:00Z) lalu 07:00Z close 3554.46 (H1 Stoch 83.3 belum cross turun); tunggu retest zona SBR/FVG 3565–3585 saat sesi London–NY | Jika harga masuk 3565–3585 dan muncul rejection H1 close bearish + Stoch cross turun saat London–NY (14:00–23:00 WIB) -> cek sizing SL >3595 & target 3522/3500 (R:R >= 2.0) | H1/H4 close >3610.09 (swing high 2026-12-29) | 2026-12-30 17:00 WIB |
