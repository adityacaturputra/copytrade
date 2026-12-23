import { Account, connectDB } from "@copytrade/shared/lib/database/index";
import {
  buildExchangeCredentials,
  ExchangeFactory,
} from "@copytrade/shared/lib/exchange/ExchangeFactory";
import type { ExchangeClient, KlineData } from "@copytrade/shared/lib/exchange/types";

export interface IndicatorSnapshot {
  rsi14: number | null;
  macd: {
    macd: number;
    signal: number;
    histogram: number;
    cross: "BULLISH" | "BEARISH" | "NONE";
  } | null;
  stoch14_3_3: {
    k: number;
    d: number;
    cross: "BULLISH" | "BEARISH" | "NONE";
  } | null;
}

function round(val: number, decimals = 4): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function emaSeries(values: number[], period: number): number[] {
  if (values.length < period) return [];
  const k = 2 / (period + 1);
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out.push(prev);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

export function calcRsi14(closes: number[]): number | null {
  const period = 14;
  if (closes.length < period + 1) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff >= 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return round(100 - 100 / (1 + rs), 2);
}

export function calcMacd(closes: number[]): IndicatorSnapshot["macd"] {
  if (closes.length < 35) return null;
  const fast = emaSeries(closes, 12);
  const slow = emaSeries(closes, 26);
  const macdLine: number[] = [];
  const offset = 26 - 12;
  for (let i = 0; i < slow.length; i++) {
    macdLine.push(fast[i + offset] - slow[i]);
  }
  const signalLine = emaSeries(macdLine, 9);
  if (signalLine.length < 2) return null;
  const lastIdx = signalLine.length - 1;
  const mCurr = macdLine[macdLine.length - 1];
  const mPrev = macdLine[macdLine.length - 2];
  const sCurr = signalLine[lastIdx];
  const sPrev = signalLine[lastIdx - 1];

  let cross: "BULLISH" | "BEARISH" | "NONE" = "NONE";
  if (mPrev <= sPrev && mCurr > sCurr) cross = "BULLISH";
  else if (mPrev >= sPrev && mCurr < sCurr) cross = "BEARISH";

  return {
    macd: round(mCurr, 4),
    signal: round(sCurr, 4),
    histogram: round(mCurr - sCurr, 4),
    cross,
  };
}

export function calcStochastic14_3_3(klines: KlineData[]): IndicatorSnapshot["stoch14_3_3"] {
  const kPeriod = 14;
  const smooth = 3;
  if (klines.length < kPeriod + smooth * 2) return null;

  const rawK: number[] = [];
  for (let i = kPeriod - 1; i < klines.length; i++) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (klines[j].high > highest) highest = klines[j].high;
      if (klines[j].low < lowest) lowest = klines[j].low;
    }
    const range = highest - lowest;
    rawK.push(range === 0 ? 50 : ((klines[i].close - lowest) / range) * 100);
  }

  const sma = (arr: number[], period: number): number[] => {
    const res: number[] = [];
    for (let i = period - 1; i < arr.length; i++) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += arr[j];
      res.push(sum / period);
    }
    return res;
  };

  const kLine = sma(rawK, smooth);
  const dLine = sma(kLine, smooth);
  if (dLine.length < 2) return null;

  const kCurr = kLine[kLine.length - 1];
  const kPrev = kLine[kLine.length - 2];
  const dCurr = dLine[dLine.length - 1];
  const dPrev = dLine[dLine.length - 2];

  let cross: "BULLISH" | "BEARISH" | "NONE" = "NONE";
  if (kPrev <= dPrev && kCurr > dCurr) cross = "BULLISH";
  else if (kPrev >= dPrev && kCurr < dCurr) cross = "BEARISH";

  return {
    k: round(kCurr, 2),
    d: round(dCurr, 2),
    cross,
  };
}

export function summarizeKlines(klines: KlineData[], tailCount: number) {
  const sorted = [...klines].sort((a, b) => a.time - b.time);
  const closes = sorted.map((c) => c.close);
  const lookback = sorted.slice(-Math.min(20, sorted.length));
  const recentHigh = lookback.length ? Math.max(...lookback.map((c) => c.high)) : null;
  const recentLow = lookback.length ? Math.min(...lookback.map((c) => c.low)) : null;
  const periodHigh = sorted.length ? Math.max(...sorted.map((c) => c.high)) : null;
  const periodLow = sorted.length ? Math.min(...sorted.map((c) => c.low)) : null;

  return {
    count: sorted.length,
    lastClose: closes.length ? closes[closes.length - 1] : null,
    recentSwingHigh: recentHigh,
    recentSwingLow: recentLow,
    periodHigh,
    periodLow,
    indicators: {
      rsi14: calcRsi14(closes),
      macd: calcMacd(closes),
      stoch14_3_3: calcStochastic14_3_3(sorted),
    } satisfies IndicatorSnapshot,
    candles: sorted.slice(-tailCount).map((c) => {
      const tsMs = c.time < 1e12 ? c.time * 1000 : c.time;
      return {
        time: new Date(tsMs).toISOString(),
        o: c.open,
        h: c.high,
        l: c.low,
        c: c.close,
        v: round(c.volume, 2),
      };
    }),
  };
}

async function fetchBybitPublicTicker(symbol: string): Promise<number> {
  const url = `https://api.bybit.com/v5/market/tickers?category=linear&symbol=${encodeURIComponent(symbol)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Bybit public ticker HTTP ${res.status}`);
  const data = (await res.json()) as { retCode?: number; result?: { list?: Array<{ lastPrice?: string }> } };
  const price = Number(data?.result?.list?.[0]?.lastPrice);
  if (data.retCode !== 0 || !Number.isFinite(price) || price <= 0) {
    throw new Error(`Invalid Bybit public ticker response for ${symbol}`);
  }
  return price;
}

async function fetchBybitPublicKlines(symbol: string, interval: string, limit: number): Promise<KlineData[]> {
  const url = `https://api.bybit.com/v5/market/kline?category=linear&symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Bybit public kline HTTP ${res.status}`);
  const data = (await res.json()) as { retCode?: number; result?: { list?: string[][] } };
  const list = data?.result?.list ?? [];
  return list
    .map((row) => ({
      time: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }))
    .filter((c) => Number.isFinite(c.time) && Number.isFinite(c.close));
}

async function resolveReadExchangeClient(accountId?: string): Promise<{
  accountName: string;
  provider: string;
  exchange: ExchangeClient;
}> {
  await connectDB();
  const account = accountId
    ? await Account.findById(accountId).lean()
    : await Account.findOne({ isActive: true }).sort({ createdAt: 1 }).lean();
  if (!account) {
    throw new Error(accountId ? `Account not found: ${accountId}` : "No active account found.");
  }
  const id = String(account._id);
  const provider = String(account.tradingPlatform ?? account.exchange ?? "paper");
  const creds = buildExchangeCredentials(
    provider,
    (account.exchangeData as Record<string, unknown>) || {},
    { proxyAffinityKey: id },
  );
  if (!creds) {
    throw new Error(`Could not build exchange credentials for account "${account.name}".`);
  }
  return {
    accountName: String(account.name),
    provider,
    exchange: ExchangeFactory.getClientForAccount(creds),
  };
}

export async function loadMarketSnapshot(params: {
  symbol: string;
  accountId?: string;
}): Promise<Record<string, unknown>> {
  const symbol = params.symbol.trim().toUpperCase();

  // Prefer Bybit public mainnet endpoints directly:
  // real market price (not synthetic demo orderbook), zero proxy quota used, no rate-limit bursts.
  try {
    const tickerPrice = await fetchBybitPublicTicker(symbol);
    const klinesW1 = await fetchBybitPublicKlines(symbol, "W", 52);
    const klinesD1 = await fetchBybitPublicKlines(symbol, "D", 180);
    const klinesH4 = await fetchBybitPublicKlines(symbol, "240", 60);
    const klinesH1 = await fetchBybitPublicKlines(symbol, "60", 60);
    const klinesM15 = await fetchBybitPublicKlines(symbol, "15", 40);

    if (
      klinesW1.length > 0 &&
      klinesD1.length > 0 &&
      klinesH4.length > 0 &&
      klinesH1.length > 0 &&
      klinesM15.length > 0
    ) {
      return {
        symbol,
        source: "bybit-public-mainnet",
        tickerPrice,
        fetchedAt: new Date().toISOString(),
        timeframes: {
          W1: summarizeKlines(klinesW1, 32),
          D1: summarizeKlines(klinesD1, 120),
          H4: summarizeKlines(klinesH4, 24),
          H1: summarizeKlines(klinesH1, 24),
          M15_poi_filter: summarizeKlines(klinesM15, 32),
        },
      };
    }
  } catch {
    // Fall back to account exchange client below (sequential to avoid proxy bursts).
  }

  const ctx = await resolveReadExchangeClient(params.accountId);
  const tickerPrice = await ctx.exchange.getTickerPrice(symbol);
  const klinesW1 = await ctx.exchange.getKlines(symbol, "1w", 52);
  const klinesD1 = await ctx.exchange.getKlines(symbol, "1d", 180);
  const klinesH4 = await ctx.exchange.getKlines(symbol, "4h", 60);
  const klinesH1 = await ctx.exchange.getKlines(symbol, "1h", 60);
  const klinesM15 = await ctx.exchange.getKlines(symbol, "15m", 40);

  return {
    symbol,
    source: `${ctx.provider}-account-fallback`,
    accountName: ctx.accountName,
    tickerPrice,
    fetchedAt: new Date().toISOString(),
    timeframes: {
      W1: summarizeKlines(klinesW1, 32),
      D1: summarizeKlines(klinesD1, 120),
      H4: summarizeKlines(klinesH4, 24),
      H1: summarizeKlines(klinesH1, 24),
      M15_poi_filter: summarizeKlines(klinesM15, 32),
    },
  };
}

export async function loadMacroContext(symbols?: string[]): Promise<Record<string, unknown>> {
  const list = (symbols && symbols.length > 0 ? symbols : ["BTCUSDT", "ETHUSDT"])
    .slice(0, 5)
    .map((s) => s.trim().toUpperCase());

  const derivatives: Array<Record<string, unknown>> = [];
  for (const symbol of list) {
    try {
      const url = `https://api.bybit.com/v5/market/tickers?category=linear&symbol=${encodeURIComponent(symbol)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        retCode?: number;
        result?: {
          list?: Array<{
            lastPrice?: string;
            fundingRate?: string;
            openInterest?: string;
            openInterestValue?: string;
            nextFundingTime?: string;
            price24hPcnt?: string;
          }>;
        };
      };
      const row = data?.result?.list?.[0];
      if (!row) continue;
      const fundingPct = round(Number(row.fundingRate ?? 0) * 100, 4);
      const crowdingHint =
        fundingPct >= 0.05
          ? "OVERCROWDED_LONG"
          : fundingPct <= -0.05
            ? "OVERCROWDED_SHORT"
            : "NEUTRAL";
      derivatives.push({
        symbol,
        lastPrice: Number(row.lastPrice ?? 0),
        change24hPct: round(Number(row.price24hPcnt ?? 0) * 100, 2),
        fundingRatePct: fundingPct,
        crowdingHint,
        openInterest: Number(row.openInterest ?? 0),
        openInterestValueUsd: round(Number(row.openInterestValue ?? 0), 0),
        nextFundingTime: row.nextFundingTime ? new Date(Number(row.nextFundingTime)).toISOString() : null,
      });
    } catch (err) {
      derivatives.push({
        symbol,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  let fearAndGreed: Record<string, unknown> | null = null;
  try {
    const res = await fetch("https://api.alternative.me/fng/?limit=1", {
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      data?: Array<{ value?: string; value_classification?: string; timestamp?: string }>;
    };
    const item = data?.data?.[0];
    if (item) {
      fearAndGreed = {
        value: Number(item.value ?? 0),
        classification: item.value_classification ?? "Unknown",
        updatedAt: item.timestamp ? new Date(Number(item.timestamp) * 1000).toISOString() : null,
      };
    }
  } catch (err) {
    fearAndGreed = { error: err instanceof Error ? err.message : String(err) };
  }

  let economicCalendar: Record<string, unknown> = { eventRisk: "UNKNOWN", upcomingHighImpactUsd: [] };
  try {
    const res = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const events = (await res.json()) as Array<{
      title?: string;
      country?: string;
      date?: string;
      impact?: string;
      forecast?: string;
      previous?: string;
    }>;
    const nowMs = Date.now();
    const upcoming = (Array.isArray(events) ? events : [])
      .filter((e) => e.country === "USD" && e.impact === "High" && e.date)
      .map((e) => {
        const tsMs = new Date(e.date as string).getTime();
        const hoursAway = round((tsMs - nowMs) / 3_600_000, 1);
        return {
          title: e.title ?? "USD Event",
          date: Number.isFinite(tsMs) ? new Date(tsMs).toISOString() : e.date,
          hoursAway,
          forecast: e.forecast ?? "",
          previous: e.previous ?? "",
        };
      })
      .filter((e) => Number.isFinite(e.hoursAway) && e.hoursAway >= -2 && e.hoursAway <= 72)
      .sort((a, b) => a.hoursAway - b.hoursAway)
      .slice(0, 6);

    const hasSoon = upcoming.some((e) => e.hoursAway >= -1 && e.hoursAway <= 6);
    economicCalendar = {
      source: "forexfactory-weekly-json",
      eventRisk: hasSoon ? "HIGH_IMPACT_SOON" : "CLEAR",
      upcomingHighImpactUsd: upcoming,
    };
  } catch (err) {
    economicCalendar = {
      eventRisk: "UNKNOWN",
      upcomingHighImpactUsd: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }

  let cryptoNews: Array<Record<string, unknown>> = [];
  let cryptoNewsError: string | undefined;
  try {
    const res = await fetch("https://cointelegraph.com/rss", {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const decodeXml = (s: string) =>
      s
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .trim();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 5);
    cryptoNews = items
      .map((m) => {
        const block = m[1];
        const title = decodeXml(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
        const link = decodeXml(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "");
        const pubRaw = decodeXml(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? "");
        const pubDate = pubRaw ? new Date(pubRaw).toISOString() : null;
        return {
          title,
          source: "Cointelegraph",
          url: link,
          publishedAt: pubDate && pubDate !== "Invalid Date" ? pubDate : pubRaw || null,
        };
      })
      .filter((n) => n.title.length > 0);
  } catch (err) {
    cryptoNewsError = err instanceof Error ? err.message : String(err);
  }

  return {
    fetchedAt: new Date().toISOString(),
    fearAndGreed,
    derivatives,
    economicCalendar,
    cryptoNews,
    ...(cryptoNewsError ? { cryptoNewsError } : {}),
  };
}
