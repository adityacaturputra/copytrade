import fs from "node:fs";
import path from "node:path";

interface Candle {
  time: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

interface TimeframeSummary {
  count: number;
  lastClose: number | null;
  recentSwingHigh: number | null;
  recentSwingLow: number | null;
  periodHigh?: number | null;
  periodLow?: number | null;
  indicators: {
    rsi14: number | null;
    macd: { macd: number; signal: number; histogram: number; cross: string } | null;
    stoch14_3_3: { k: number; d: number; cross: string } | null;
  };
  candles: Candle[];
}

export interface ReportPayload {
  generatedAt: string;
  paused: boolean;
  dryRun: boolean;
  demoOnly: boolean;
  sessionActive: boolean;
  wibTime: string;
  stats: Record<string, unknown>;
  riskConfig: Record<string, unknown>;
  portfolioContext: Record<string, unknown>;
  accounts: Array<{
    name: string;
    totalBalance: number;
    openPositionsCount: number;
    isDemo: boolean;
  }>;
  recentSignals: Array<{
    sourceTimestamp?: string | Date | null;
    author?: string | null;
    signalType?: string | null;
    status?: string | null;
    content?: string | null;
  }>;
  macro: {
    fearAndGreed?: { value?: number; classification?: string } | null;
    derivatives?: Array<{
      symbol: string;
      lastPrice?: number;
      change24hPct?: number;
      fundingRatePct?: number;
      crowdingHint?: string;
      openInterestValueUsd?: number;
    }>;
    economicCalendar?: {
      eventRisk?: string;
      upcomingHighImpactUsd?: Array<{
        title: string;
        date: string;
        hoursAway?: number;
        forecast?: string;
        previous?: string;
      }>;
    };
    cryptoNews?: Array<{
      title: string;
      source?: string;
      url?: string;
      publishedAt?: string | null;
    }>;
  };
  markets: Array<{
    symbol: string;
    tickerPrice: number;
    source: string;
    timeframes: Record<string, TimeframeSummary>;
  }>;
  watchlistMarkdown: string;
  activePlans: Record<string, string>;
  lessonsMarkdown: string;
}

function esc(str: unknown): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNum(val: unknown, decimals = 2): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtWibTime(isoOrDate: string | Date | number | null | undefined, includeDate = false): string {
  if (!isoOrDate) return "—";
  const d =
    typeof isoOrDate === "number"
      ? new Date(isoOrDate < 1e12 ? isoOrDate * 1000 : isoOrDate)
      : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return "—";
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  return includeDate ? `${parts.day}/${parts.month} ${parts.hour}:${parts.minute}` : `${parts.hour}:${parts.minute}`;
}

function fmtWibDate(isoOrDate: string | Date | number | null | undefined): string {
  if (!isoOrDate) return "—";
  const d =
    typeof isoOrDate === "number"
      ? new Date(isoOrDate < 1e12 ? isoOrDate * 1000 : isoOrDate)
      : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return "—";
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "2-digit",
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month}`;
}

function renderCandlestickSvg(tf: TimeframeSummary | undefined, tickerPrice: number, tfKey?: string): string {
  if (!tf || !tf.candles || tf.candles.length === 0) {
    return `<div class="empty-chart">No candle data</div>`;
  }
  const width = 640;
  const height = 220;
  const padL = 12;
  const padR = 72;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const prices = tf.candles.flatMap((c) => [c.h, c.l]);
  if (Number.isFinite(tickerPrice) && tickerPrice > 0) prices.push(tickerPrice);
  if (tf.recentSwingHigh) prices.push(tf.recentSwingHigh);
  if (tf.recentSwingLow) prices.push(tf.recentSwingLow);

  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const span = Math.max(maxP - minP, minP * 0.002, 1e-6);
  const yMin = minP - span * 0.08;
  const yMax = maxP + span * 0.08;
  const yOf = (p: number) => padT + ((yMax - p) / (yMax - yMin)) * plotH;

  const count = tf.candles.length;
  const step = plotW / Math.max(count, 1);
  const bodyW = Math.max(2.2, Math.min(18, step * 0.62));
  const labelEvery = Math.max(1, Math.ceil(count / 8));

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((r) => {
      const y = padT + r * plotH;
      const p = yMax - r * (yMax - yMin);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="#243044" stroke-width="1"/>
              <text x="${width - padR + 6}" y="${(y + 3).toFixed(1)}" fill="#6b7f99" font-size="9.5">${fmtNum(p, p > 1000 ? 1 : 2)}</text>`;
    })
    .join("");

  const levelLine = (price: number | null, color: string, label: string) => {
    if (!price || !Number.isFinite(price)) return "";
    const y = yOf(price);
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="${color}" stroke-width="1.2" stroke-dasharray="4 3"/>
            <rect x="${width - padR + 2}" y="${(y - 8).toFixed(1)}" width="66" height="15" rx="3" fill="${color}"/>
            <text x="${width - padR + 6}" y="${(y + 3).toFixed(1)}" fill="#0b1220" font-size="9.5" font-weight="700">${esc(label)}</text>`;
  };

  const candlesSvg = tf.candles
    .map((c, idx) => {
      const cx = padL + idx * step + step / 2;
      const up = c.c >= c.o;
      const color = up ? "#22c55e" : "#ef4444";
      const yHigh = yOf(c.h);
      const yLow = yOf(c.l);
      const yOpen = yOf(c.o);
      const yClose = yOf(c.c);
      const yTop = Math.min(yOpen, yClose);
      const h = Math.max(2, Math.abs(yClose - yOpen));
      const showLabel = idx % labelEvery === 0 || idx === count - 1;
      const tickText = tfKey === "D1" || tfKey === "W1" ? fmtWibDate(c.time) : fmtWibTime(c.time);
      const label = showLabel
        ? `<text x="${cx.toFixed(1)}" y="${height - 8}" text-anchor="middle" fill="#8fa0b8" font-size="9">${tickText}</text>`
        : "";
      return `<line x1="${cx.toFixed(1)}" y1="${yHigh.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yLow.toFixed(1)}" stroke="${color}" stroke-width="1.3"/>
              <rect x="${(cx - bodyW / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${bodyW.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="${color}"/>
              ${label}`;
    })
    .join("");

  return `<svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Candlestick chart">
    ${gridLines}
    ${levelLine(tf.recentSwingHigh, "#f87171", `SH ${fmtNum(tf.recentSwingHigh, 0)}`)}
    ${levelLine(tf.recentSwingLow, "#34d399", `SL ${fmtNum(tf.recentSwingLow, 0)}`)}
    ${levelLine(tickerPrice, "#60a5fa", `${fmtNum(tickerPrice, tickerPrice > 1000 ? 1 : 2)}`)}
    ${candlesSvg}
  </svg>`;
}

export function renderDailyReportHtml(data: ReportPayload): string {
  const totalDemoBalance = data.accounts.reduce((acc, a) => acc + (a.totalBalance || 0), 0);
  const totalOpenPos = data.accounts.reduce((acc, a) => acc + (a.openPositionsCount || 0), 0);
  const fg = data.macro?.fearAndGreed;
  const fgColor =
    (fg?.value ?? 50) <= 25 ? "#ef4444" : (fg?.value ?? 50) >= 75 ? "#22c55e" : "#f59e0b";
  const cal = data.macro?.economicCalendar;
  const eventRisk = cal?.eventRisk ?? "UNKNOWN";
  const calRows = (cal?.upcomingHighImpactUsd ?? [])
    .slice(0, 6)
    .map(
      (e) => `<tr>
        <td class="muted nowrap">${esc(fmtWibTime(e.date, true))} WIB</td>
        <td><b>${esc(e.title)}</b></td>
        <td class="muted nowrap">${e.hoursAway != null ? `${e.hoursAway >= 0 ? "+" : ""}${e.hoursAway}j` : "—"}</td>
        <td class="muted nowrap">${esc(e.forecast || "—")} / ${esc(e.previous || "—")}</td>
      </tr>`,
    )
    .join("");
  const newsItems = (data.macro?.cryptoNews ?? [])
    .slice(0, 5)
    .map(
      (n) => `<li><span class="muted nowrap">${esc(fmtWibTime(n.publishedAt, true))} WIB</span> — ${
        n.url
          ? `<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer" style="color:#93c5fd;text-decoration:none">${esc(n.title)}</a>`
          : esc(n.title)
      }</li>`,
    )
    .join("");

  const marketCards = data.markets
    .map((m, idx) => {
      const deriv = data.macro?.derivatives?.find((d) => d.symbol === m.symbol);
      const tfs = ["W1", "D1", "H4", "H1", "M15_poi_filter"];
      const defaultTf = "H4";
      const tfButtons = tfs
        .map(
          (tf) =>
            `<button class="tab-btn ${tf === defaultTf ? "active" : ""}" onclick="switchTf(${idx}, '${tf}', this)">${tf === "M15_poi_filter" ? "M15 (POI)" : tf}</button>`,
        )
        .join("");
      const tfPanels = tfs
        .map((tf) => {
          const summary = m.timeframes[tf];
          const ind = summary?.indicators;
          const pDec = m.tickerPrice > 1000 ? 0 : 2;
          return `<div class="tf-panel ${tf === defaultTf ? "active" : ""}" data-market="${idx}" data-tf="${tf}">
            ${renderCandlestickSvg(summary, m.tickerPrice, tf)}
            <div class="ind-row">
              <span class="pill">RSI(14): <b>${ind?.rsi14 ?? "—"}</b></span>
              <span class="pill">MACD: <b>${ind?.macd ? `${ind.macd.histogram >= 0 ? "+" : ""}${ind.macd.histogram} (${ind.macd.cross})` : "—"}</b></span>
              <span class="pill">Stoch(14,3,3): <b>${ind?.stoch14_3_3 ? `${ind.stoch14_3_3.k}/${ind.stoch14_3_3.d} (${ind.stoch14_3_3.cross})` : "—"}</b></span>
              <span class="pill">Swing(20): <b>${fmtNum(summary?.recentSwingLow, pDec)} – ${fmtNum(summary?.recentSwingHigh, pDec)}</b></span>
              <span class="pill">Range(${summary?.count ?? 0}): <b>${fmtNum(summary?.periodLow, pDec)} – ${fmtNum(summary?.periodHigh, pDec)}</b></span>
            </div>
          </div>`;
        })
        .join("");

      return `<section class="card market-card">
        <div class="market-head">
          <div>
            <h2>${esc(m.symbol)}</h2>
            <span class="muted">${esc(m.source)} · Funding: <b>${deriv?.fundingRatePct ?? "—"}%</b> (${esc(deriv?.crowdingHint ?? "—")}) · OI: <b>$${deriv?.openInterestValueUsd ? (deriv.openInterestValueUsd >= 1e9 ? fmtNum(deriv.openInterestValueUsd / 1e9, 2) + "B" : fmtNum(deriv.openInterestValueUsd / 1e6, 0) + "M") : "—"}</b></span>
          </div>
          <div class="price-box">
            <div class="price">$${fmtNum(m.tickerPrice, m.tickerPrice > 1000 ? 1 : 2)}</div>
            <div class="${(deriv?.change24hPct ?? 0) >= 0 ? "pos" : "neg"}">${(deriv?.change24hPct ?? 0) >= 0 ? "+" : ""}${deriv?.change24hPct ?? 0}% (24h)</div>
          </div>
        </div>
        <div class="tabs">${tfButtons}</div>
        ${tfPanels}
      </section>`;
    })
    .join("");

  const accountRows = data.accounts
    .map(
      (a) => `<tr>
        <td>${esc(a.name)}</td>
        <td><span class="badge badge-blue">${a.isDemo ? "DEMO" : "REAL"}</span></td>
        <td class="right">$${fmtNum(a.totalBalance, 2)}</td>
        <td class="right">${a.openPositionsCount}</td>
      </tr>`,
    )
    .join("");

  const signalRows = data.recentSignals
    .slice(0, 8)
    .map(
      (s) => `<tr>
        <td class="muted nowrap">${esc(fmtWibTime(s.sourceTimestamp, true))} WIB</td>
        <td><b>${esc(s.author ?? "—")}</b></td>
        <td><span class="badge">${esc(s.signalType ?? "unknown")}</span></td>
        <td>${esc((s.content ?? "").slice(0, 110))}</td>
      </tr>`,
    )
    .join("");

  const planEntries = Object.entries(data.activePlans);
  const plansHtml =
    planEntries.length === 0
      ? `<p class="muted">Tidak ada posisi aktif di <code>memory/plans/</code>.</p>`
      : planEntries
          .map(
            ([id, md]) => `<div class="plan-box"><h3>Plan: <code>${esc(id)}</code></h3><pre>${esc(md)}</pre></div>`,
          )
          .join("");

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CopyTrade Daily & Live Trading Report</title>
  <style>
    :root {
      --bg: #0b1120; --card: #111827; --border: #243044; --text: #e5edf8; --muted: #8fa0b8;
      --green: #22c55e; --red: #ef4444; --blue: #3b82f6; --amber: #f59e0b;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); padding: 20px; line-height: 1.5; }
    .wrap { max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; padding: 16px 20px; background: var(--card); border: 1px solid var(--border); border-radius: 14px; }
    header h1 { margin: 0; font-size: 20px; }
    .badges { display: flex; flex-wrap: wrap; gap: 8px; }
    .badge { font-size: 11px; font-weight: 700; padding: 4px 9px; border-radius: 999px; background: #1e293b; color: #cbd5e1; }
    .badge-green { background: rgba(34,197,94,.16); color: #4ade80; }
    .badge-blue { background: rgba(59,130,246,.16); color: #60a5fa; }
    .badge-amber { background: rgba(245,158,11,.16); color: #fbbf24; }
    .badge-red { background: rgba(239,68,68,.16); color: #f87171; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 12px; }
    .kpi { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
    .kpi .label { font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); }
    .kpi .val { font-size: 22px; font-weight: 700; margin-top: 4px; }
    .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 16px 18px; }
    .card h2 { margin: 0 0 8px; font-size: 16px; }
    .card h3 { margin: 0 0 6px; font-size: 14px; }
    .market-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 10px; }
    .price-box { text-align: right; }
    .price { font-size: 20px; font-weight: 700; }
    .pos { color: var(--green); font-size: 12px; font-weight: 600; }
    .neg { color: var(--red); font-size: 12px; font-weight: 600; }
    .muted { color: var(--muted); font-size: 12px; }
    .tabs { display: flex; gap: 6px; margin-bottom: 8px; }
    .tab-btn { background: #1e293b; color: var(--muted); border: 1px solid var(--border); border-radius: 8px; padding: 5px 10px; font-size: 12px; cursor: pointer; font-weight: 600; }
    .tab-btn.active { background: var(--blue); color: #fff; border-color: var(--blue); }
    .tf-panel { display: none; }
    .tf-panel.active { display: block; }
    .chart-svg { width: 100%; height: auto; background: #0d1526; border-radius: 10px; border: 1px solid var(--border); }
    .ind-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .pill { font-size: 11px; background: #172033; border: 1px solid var(--border); padding: 4px 8px; border-radius: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; }
    .right { text-align: right; }
    .nowrap { white-space: nowrap; }
    pre { white-space: pre-wrap; word-break: break-word; background: #0d1526; border: 1px solid var(--border); border-radius: 10px; padding: 12px; font-size: 12px; color: #cbd5e1; margin: 6px 0 0; }
    .checklist { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; font-size: 12.5px; }
    .chk { background: #0d1526; border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; }
    footer { text-align: center; color: var(--muted); font-size: 11px; padding: 8px 0 20px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>CopyTrade — Daily & Live Trading Report</h1>
        <div class="muted">Updated ${esc(data.wibTime)} WIB · 0 Extra LLM Tokens (Deterministic Render)</div>
      </div>
      <div class="badges">
        <span class="badge ${data.paused ? "badge-red" : "badge-green"}">${data.paused ? "PAUSED" : "RUNNING"}</span>
        <span class="badge badge-blue">${data.demoOnly ? "DEMO_ONLY" : "REAL_ALLOWED"}</span>
        <span class="badge ${data.dryRun ? "badge-amber" : "badge-green"}">${data.dryRun ? "DRY_RUN" : "DEMO_LIVE"}</span>
        <span class="badge ${data.sessionActive ? "badge-green" : "badge-amber"}">${data.sessionActive ? "LONDON–NY ACTIVE" : "OFF-SESSION"}</span>
      </div>
    </header>

    <section class="kpis">
      <div class="kpi"><div class="label">Total Demo Equity</div><div class="val">$${fmtNum(totalDemoBalance, 2)}</div></div>
      <div class="kpi"><div class="label">Live Open Positions</div><div class="val">${totalOpenPos}</div></div>
      <div class="kpi"><div class="label">Pending Drafts</div><div class="val">${esc(data.stats?.pendingDrafts ?? 0)}</div></div>
      <div class="kpi"><div class="label">Executed / Closed</div><div class="val">${esc(data.stats?.executedSignals ?? 0)} / ${esc(data.stats?.closedPositions ?? 0)}</div></div>
      <div class="kpi"><div class="label">Fear & Greed</div><div class="val" style="color:${fgColor}">${esc(fg?.value ?? "—")} <span style="font-size:12px;font-weight:500">${esc(fg?.classification ?? "")}</span></div></div>
    </section>

    <section class="card">
      <h2>Confluence Checklist (Trading Style Snapshot)</h2>
      <div class="checklist">
        <div class="chk">${data.sessionActive ? "✅" : "⏳"} Sesi London–NY (14:00–23:00 WIB)</div>
        <div class="chk">${totalOpenPos > 0 ? "✅" : "⏳"} Posisi Aktif: ${totalOpenPos}</div>
        <div class="chk">${(fg?.value ?? 50) <= 20 ? "⚠️" : "✅"} Macro Sentiment: ${esc(fg?.classification ?? "—")} (${esc(fg?.value ?? "—")})</div>
        <div class="chk">${eventRisk === "HIGH_IMPACT_SOON" ? "⚠️" : "✅"} Event Risk USD: ${esc(eventRisk)}</div>
        <div class="chk">✅ Hard Guardrail: SL Fisik Wajib · Max Lev ${esc(data.riskConfig?.maxLeverage ?? "—")}x</div>
      </div>
    </section>

    ${marketCards}

    <div class="grid2">
      <section class="card">
        <h2>Akun Demo Aktif (Live Exchange)</h2>
        <table>
          <thead><tr><th>Akun</th><th>Mode</th><th class="right">Equity</th><th class="right">Open</th></tr></thead>
          <tbody>${accountRows}</tbody>
        </table>
      </section>
      <section class="card">
        <h2>Active Position Plans (<code>memory/plans/</code>)</h2>
        ${plansHtml}
      </section>
    </div>

    <div class="grid2">
      <section class="card">
        <h2>Kalender Ekonomi USD (High Impact) <span class="badge ${eventRisk === "HIGH_IMPACT_SOON" ? "badge-red" : "badge-green"}">${esc(eventRisk)}</span></h2>
        <table>
          <thead><tr><th>Waktu (WIB)</th><th>Event</th><th>In</th><th>Fcst / Prev</th></tr></thead>
          <tbody>${calRows || `<tr><td colspan="4" class="muted">Tidak ada event High-Impact USD dalam 72 jam ke depan.</td></tr>`}</tbody>
        </table>
      </section>
      <section class="card">
        <h2>Top 5 Crypto News (Cointelegraph)</h2>
        ${newsItems ? `<ul style="margin:6px 0 0;padding-left:18px;font-size:12.5px;display:flex;flex-direction:column;gap:6px">${newsItems}</ul>` : `<p class="muted">Belum ada berita tersedia.</p>`}
      </section>
    </div>

    <section class="card">
      <h2>Sinyal Discord Terbaru</h2>
      <table>
        <thead><tr><th>Waktu (WIB)</th><th>Author</th><th>Type</th><th>Pesan</th></tr></thead>
        <tbody>${signalRows || `<tr><td colspan="4" class="muted">Belum ada sinyal.</td></tr>`}</tbody>
      </table>
    </section>

    <div class="grid2">
      <section class="card">
        <h2>Active Watchlist (<code>memory/watchlist.md</code>)</h2>
        <pre>${esc(data.watchlistMarkdown || "(kosong)")}</pre>
      </section>
      <section class="card">
        <h2>Lessons Learned (<code>memory/lessons-learned.md</code>)</h2>
        <pre>${esc(data.lessonsMarkdown || "(kosong)")}</pre>
      </section>
    </div>

    <footer>Generated deterministically by <code>copytrade-mcp</code> · Zero External LLM API Keys · Protected by Bearer Token</footer>
  </div>
  <script>
    function switchTf(marketIdx, tf, btn) {
      document.querySelectorAll('.tf-panel[data-market="' + marketIdx + '"]').forEach(p => {
        p.classList.toggle('active', p.getAttribute('data-tf') === tf);
      });
      btn.parentElement.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    }
  </script>
</body>
</html>`;
}

export function saveReportToDisk(memoryDir: string, html: string, dateStr: string): string {
  const reportsDir = path.resolve(memoryDir, "..", "reports", "daily");
  fs.mkdirSync(reportsDir, { recursive: true });
  const filePath = path.join(reportsDir, `${dateStr}.html`);
  fs.writeFileSync(filePath, html, "utf8");
  return filePath;
}
