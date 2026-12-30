# Active Watchlist (Pre-Trade / Menunggu Konfirmasi)

> **Aturan:** Maksimal **3 kandidat aktif** agar tetap fokus dan anti-bloat.
> - Hanya ubah file ini saat ada **kandidat baru**, **perubahan fase** (mis. *menunggu IDM sweep* → *sweep terjadi, tunggu close H1*), atau **expired/dibatalkan**.
> - **Wajib TTL:** Setiap kandidat wajib punya batas waktu (`expireAt`, mis. 4–6 jam). Jika lewat dan tidak confirm → hapus dari tabel.
> - Begitu posisi benar-benar terbuka, pindahkan konteksnya ke `memory/plans/<position_id>.md`.

| Symbol / Bias | Sumber | Status / Fase | If–Then Trigger | Invalidation | Expire (WIB) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| BTCUSDT SHORT | Discord anakin.hl (msg 1587550720435953826 & 1587677178081054792) | H1 03:00Z close bearish 47,870.5 (MACD bearish cross) lalu turun ke 47,677 (dekat Monday low 47,646.5); tunggu retest supply 48,050–48,350 atau breakdown H1 close <47,646 + retest saat sesi 14:00 WIB | Jika retest 48,050–48,350 ditolak H1 close bearish (SL >48,450) ATAU H1/H4 close bersih <47,646 + retest gagal reclaim 47,646 saat London–NY (14:00–23:00 WIB) -> cek sizing & R:R >= 2.0 | H1/H4 close >48,620 | 2026-12-30 17:00 WIB |
| XAUTUSDT SHORT | Autonomous Core Pair Scan | Breakdown D1 double bottom 3554.36 ke 3522.69 (H4 Stoch 12.6 oversold); tunggu pullback ke area SBR/FVG 3565–3585 saat sesi London–NY | Jika harga retest 3565–3585 dan muncul rejection H1 close bearish + Stoch cross turun saat London–NY (14:00–23:00 WIB) -> cek sizing SL >3595 & target 3522/3500 | H1/H4 close >3610.09 (swing high 2026-12-29) | 2026-12-30 17:00 WIB |
