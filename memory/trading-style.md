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
- **Instrumen / Pair Fokus:** Mengikuti saran/sinyal dari channel Discord aktif (wajib tetap lewat filter likuiditas/spread wajar, `SignalConfig.allowedSymbols` jika diisi, dan cek korelasi di `PortfolioContext` agar tidak menumpuk risiko searah). **Pair Inti Terpantau (Bybit Linear):** **`BTCUSDT`**, **`ETHUSDT`**, dan **`XAUTUSDT`** *(pengganti `XAUUSD` tanpa MT5/Wine di Linux VPS — lebih likuid dari `PAXGUSDT`; hindari entry baru `XAUTUSDT` saat weekend karena likuiditas tipis & patuhi flag `HIGH_IMPACT_SOON` pada berita USD seperti `Core PCE`/`CPI`/`FOMC`/`NFP`)*.
- **Timeframe Utama:** Swing — **`W1`** (32 candle ~7.5 bulan, range `52w` dari `periodHigh`/`periodLow`) untuk *big-picture* arah & liquidity pool besar; **`D1`** (120 candle ~4 bulan, range `180d` ~6 bulan) untuk macro bias & major SNR/OB; **`H4`** untuk struktur/bias swing utama; **`H1`** untuk konfirmasi entry & manajemen posisi (selaras 1:1 dengan cron tiap jam). **`M15` (opsional):** hanya sebagai *micro-filter* (cek 4 candle `M15` terakhir saat harga sudah masuk POI `H1`/`H4` untuk melihat rejection/CHoCH awal) — **jangan** dipakai sebagai trigger utama, trailing SL, atau alasan *cut early*.
- **Sesi Aktif:** Prioritas **London–NY overlap (`14:00–23:00 WIB`)** untuk mencari entry baru. Di luar sesi aktif: tetap pantau posisi terbuka (SL/TP/invalidation), tapi lebih selektif/tahan entry baru saat volume tipis.
- **Aturan Anti-Overmanagement (untuk Cron Hourly):** Karena cron berjalan tiap jam sementara strategi berbasis `H1`/`H4`, hanya evaluasi perubahan struktur pada **candle close** (`H1`/`H4`). Jika belum ada candle close signifikan, sinyal Discord baru, atau level invalidation tersentuh → **wajib `NO-OP`**.
- **Maks. Total Exposure Terbuka:** *(opsional — isi hanya jika ingin batas gabungan di luar `maxRiskPerTradePercent` × `maxPositions`)*

## Sumber Sinyal (Discord / Telegram)
- Sinyal masuk di-fetch dari channel aktif melalui `copytrade` (`DiscordSourceProvider` / `ProcessedMessage` / `DraftTrade`, dibaca via `get_hourly_briefing` / `fetch_source_messages`).
- **Aturan filter:** Pesan Discord/Telegram diperlakukan sebagai **kandidat ide**, bukan eksekusi buta — tetap harus melewati validasi checklist teknikal di bawah dan guardrail `RiskSettings` DB.
- Catat sumber (`sourceName` / `channelId` / `messageId`) di `memory/plans/<position_id>.md` agar performa tiap channel bisa dievaluasi saat `close-trade-eval`.

## Setup Valid (Hard Gate vs Skor Konfluensi)

> Pisahkan syarat **wajib mutlak** dari **poin konfluensi** agar tidak terjadi *paralysis by perfection* (selalu `NO-OP`). Catat skor (mis. `4/5 — Tier A`) di `memory/plans/<position_id>.md` dan `memory/journal/` untuk evaluasi winrate & `R-multiple` per tier.

### A. Hard Gate (Wajib Mutlak — Tidak Boleh Ditawar)
- **Proteksi Wajib:** Stop Loss fisik wajib terpasang saat entry (`skipNoSL` & lolos semua guardrail `RiskSettings` DB).
- **Struktur & Invalidation:** Ada level invalidasi jelas + 1 baris `Counter-Thesis`.
- **Anti-Chase:** Tidak mengejar candle impulsif tanpa close `H1`.

### B. Skor Konfluensi (5 Poin)
1. **HTF Bias Searah:** Arah `W1`/`D1`/`H4` selaras dengan entry (hindari counter-trend tanpa CHoCH jelas).
2. **Lokasi POI / OB / S&R:** Harga berada di area Order Block / Order Flow / S&R kunci (bukan di tengah range).
3. **Trigger Likuiditas / Level:** Ada **IDM / Liquidity Sweep** *atau* **Breakout + Close (& idealnya Retest)** dari S&R relevan.
4. **Oscillator Check (salah satu / kombinasi seperlunya — bukan wajib semua):**
   - **MACD `(12, 26, 9)`** — arah & crossover momentum.
   - **Stochastic `(14, 3, 3)`** — timing reversal di area OB/POI.
   - **RSI `(14)`** — kondisi jenuh & konfirmasi momentum.
   - *(Divergence setelah sweep/di area OB/S&R adalah bonus kuat, bukan alasan entry tunggal.)*
5. **Sesi Aktif:** Entry terjadi di jendela **London–NY overlap (`14:00–23:00 WIB`)**.

### C. Keputusan Tier (Sizing)
- **Skor `4–5 / 5` (Tier A / A+):** Eksekusi dengan **risk normal (`1.0×` dari `RiskSettings`)**.
- **Skor `3 / 5` (Tier B):** Boleh eksekusi *(terutama di fase Demo untuk pengumpulan data)* dengan **risk setengah (`0.5×`)**.
- **Skor `≤ 2 / 5`:** Skip (`NO-OP`).

## Aturan Manajemen & Keluar
- Geser SL ke BEP saat: *(isi, contoh: harga mencapai +1.5R atau break structure baru)*
- **Dilarang keras** menggeser SL menjauh dari harga entry.
- Cut early (invalidation) jika: *(isi kondisi invalidation)*

## Pantangan / Trigger Overtrading
- *(isi, contoh: jangan entry setelah 2× loss beruntun di hari yang sama)*
- *(isi, contoh: jangan kejar candle impulsif tanpa close H1 + retest)*
