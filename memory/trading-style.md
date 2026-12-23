# Personal Trading Style

> File ini khusus menyimpan **aturan kualitatif** (setup, invalidation, disiplin) yang tidak ada di database.
>
> **Single Source of Truth:** Semua angka limit risiko **tidak diduplikasi di sini** — selalu baca langsung dari **MongoDB `RiskSettings`** (override `global → account → source_chat`, lihat `shared/src/lib/risk/index.ts`) via tool `get_hourly_briefing` / `get_risk_settings`:
> - `riskPerTradePercent`, `maxRiskPerTradePercent`
> - `maxPositions` / `maxOpenPositions`, `maxDailyLossPercent`
> - `minPositionSizeUsdt` / `maxPositionSizeUsdt`, `defaultPositionSize`
> - `minLeverage` / `maxLeverage` / `defaultLeverage`
> - `skipNoSL`, `defaultRR`, `trailingStopMode`, `tpCloseMode` (`equal` | `halving`)

## Preferensi & Fokus (Di Luar RiskSettings DB)
- **Instrumen / Pair Fokus:** Mengikuti saran/sinyal dari channel Discord aktif (wajib tetap lewat filter likuiditas/spread wajar, `SignalConfig.allowedSymbols` jika diisi, dan cek korelasi di `PortfolioContext` agar tidak menumpuk risiko searah).
- **Timeframe Utama:** Swing — **`W1`** (32 candle ~7.5 bulan, range `52w` dari `periodHigh`/`periodLow`) untuk *big-picture* arah & liquidity pool besar; **`D1`** (120 candle ~4 bulan, range `180d` ~6 bulan) untuk macro bias & major SNR/OB; **`H4`** untuk struktur/bias swing utama; **`H1`** untuk konfirmasi entry & manajemen posisi (selaras 1:1 dengan cron tiap jam). **`M15` (opsional):** hanya sebagai *micro-filter* (cek 4 candle `M15` terakhir saat harga sudah masuk POI `H1`/`H4` untuk melihat rejection/CHoCH awal) — **jangan** dipakai sebagai trigger utama, trailing SL, atau alasan *cut early*.
- **Sesi Aktif:** Prioritas **London–NY overlap (`14:00–23:00 WIB`)** untuk mencari entry baru. Di luar sesi aktif: tetap pantau posisi terbuka (SL/TP/invalidation), tapi lebih selektif/tahan entry baru saat volume tipis.
- **Aturan Anti-Overmanagement (untuk Cron Hourly):** Karena cron berjalan tiap jam sementara strategi berbasis `H1`/`H4`, hanya evaluasi perubahan struktur pada **candle close** (`H1`/`H4`). Jika belum ada candle close signifikan, sinyal Discord baru, atau level invalidation tersentuh → **wajib `NO-OP`**.
- **Maks. Total Exposure Terbuka:** *(opsional — isi hanya jika ingin batas gabungan di luar `maxRiskPerTradePercent` × `maxPositions`)*

## Sumber Sinyal (Discord / Telegram)
- Sinyal masuk di-fetch dari channel aktif melalui `copytrade` (`DiscordSourceProvider` / `ProcessedMessage` / `DraftTrade`, dibaca via `get_hourly_briefing` / `fetch_source_messages`).
- **Aturan filter:** Pesan Discord/Telegram diperlakukan sebagai **kandidat ide**, bukan eksekusi buta — tetap harus melewati validasi checklist teknikal di bawah dan guardrail `RiskSettings` DB.
- Catat sumber (`sourceName` / `channelId` / `messageId`) di `memory/plans/<position_id>.md` agar performa tiap channel bisa dievaluasi saat `close-trade-eval`.

## Setup Valid (Entry Checklist)
1. **SMC (Struktur & Likuiditas):**
   - **Market Structure Trend:** Arah tren utama konsisten (HTF dan LTF selaras; hindari counter-trend tanpa konfirmasi jelas).
   - **Order Flow / Order Block (POI):** Entry berada di area OB / Order Flow yang jelas dan penting (bukan di tengah range).
   - **Inducement (IDM) / Liquidity Sweep:** Pastikan inducement sudah tersapu terlebih dahulu untuk mengurangi risiko kena jebakan likuidasi.
2. **SNR (Struktur Level):**
   - **Breakout & Konfirmasi S&R:** Ada konfirmasi breakout/close (dan idealnya retest) dari level Support/Resistance terakhir yang relevan.
3. **Oscillator Check (Konfluensi Pendukung — Default Standar):**
   - Gunakan salah satu / kombinasi seperlunya (bukan wajib semua bersamaan agar tidak *analysis paralysis*):
     - **MACD `(12, 26, 9)`** — konfirmasi arah & crossover momentum.
     - **Stochastic `(14, 3, 3)`** — timing reversal di area OB/POI (lebih stabil dibanding setting cepat `5,3,3`).
     - **RSI `(14)`** — kondisi jenuh & konfirmasi momentum.
   - **Divergence:** Dipakai sebagai **faktor pendukung kuat** (nilai plus besar bila terjadi tepat setelah sweep inducement di area OB/S&R), bukan alasan entry tunggal.
4. **Proteksi Wajib:** Stop Loss fisik wajib terpasang saat entry (mengikuti `skipNoSL` di `RiskSettings`).

## Aturan Manajemen & Keluar
- Geser SL ke BEP saat: *(isi, contoh: harga mencapai +1.5R atau break structure baru)*
- **Dilarang keras** menggeser SL menjauh dari harga entry.
- Cut early (invalidation) jika: *(isi kondisi invalidation)*

## Pantangan / Trigger Overtrading
- *(isi, contoh: jangan entry setelah 2× loss beruntun di hari yang sama)*
- *(isi, contoh: jangan kejar candle impulsif tanpa close H1 + retest)*
