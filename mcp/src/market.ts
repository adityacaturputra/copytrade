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
  // Align fast with slow (slow starts at index 25, fast at index 11 -> offset 14)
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

  return {
    count: sorted.length,
    lastClose: closes.length ? closes[closes.length - 1] : null,
    recentSwingHigh: recentHigh,
    recentSwingLow: recentLow,
    indicators: {
      rsi14: calcRsi14(closes),
      macd: calcMacd(closes),
      stoch14_3_3: calcStochastic14_3_3(sorted),
    } satisfies IndicatorSnapshot,
    candles: sorted.slice(-tailCount).map((c) => ({
      time: new Date(c.time).toISOString(),
      o: c.open,
      h: c.high,
      l: c.low,
      c: c.close,
      v: round(c.volume, 2),
    })),
  };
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
  const ctx = await resolveReadExchangeClient(params.accountId);

  const [tickerPrice, klinesH4, klinesH1, klinesM15] = await Promise.all([
    ctx.exchange.getTickerPrice(symbol),
    ctx.exchange.getKlines(symbol, "4h", 60),
    ctx.exchange.getKlines(symbol, "1h", 60),
    ctx.exchange.getKlines(symbol, "15m", 40),
  ]);

  return {
    symbol,
    provider: ctx.provider,
    accountName: ctx.accountName,
    tickerPrice,
    fetchedAt: new Date().toISOString(),
    timeframes: {
      H4: summarizeKlines(klinesH4, 6),
      H1: summarizeKlines(klinesH1, 8),
      M15_poi_filter: summarizeKlines(klinesM15, 4),
    },
  };
}
