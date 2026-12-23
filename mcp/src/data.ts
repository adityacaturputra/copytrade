import {
  Account,
  connectDB,
  DiscordSource,
  getAllPositions,
  getOpenPositions,
  getPendingDrafts,
  getRecentLogs,
  getRecentMessages,
  getStats,
  getTradingMode,
} from "@copytrade/shared/lib/database/index";
import { resolveEffectiveRiskConfig } from "@copytrade/shared/lib/risk/index";

export interface PortfolioContext {
  openCount: number;
  longCount: number;
  shortCount: number;
  bias: "LONG" | "SHORT" | "NEUTRAL" | "MIXED";
  totalMarginUsdt: number;
  totalNotionalUsdt: number;
  totalEstimatedRiskUsdt: number;
}

export function buildPortfolioContext(
  positions: Array<{
    side?: string;
    entryPrice?: number;
    stopLossPrice?: number | null;
    quantity?: number;
    leverage?: number;
    margin?: number | null;
  }>,
): PortfolioContext {
  let longCount = 0;
  let shortCount = 0;
  let totalMarginUsdt = 0;
  let totalNotionalUsdt = 0;
  let totalEstimatedRiskUsdt = 0;

  for (const p of positions) {
    if (p.side === "LONG") longCount += 1;
    else if (p.side === "SHORT") shortCount += 1;

    const entry = Number(p.entryPrice ?? 0);
    const qty = Number(p.quantity ?? 0);
    const lev = Math.max(1, Number(p.leverage ?? 1));
    const notional = entry * qty;
    const margin = Number(p.margin ?? (notional / lev));

    totalNotionalUsdt += Number.isFinite(notional) ? notional : 0;
    totalMarginUsdt += Number.isFinite(margin) ? margin : 0;

    if (p.stopLossPrice && Number.isFinite(p.stopLossPrice) && entry > 0 && qty > 0) {
      totalEstimatedRiskUsdt += Math.abs(entry - p.stopLossPrice) * qty;
    }
  }

  let bias: PortfolioContext["bias"] = "NEUTRAL";
  if (longCount > 0 && shortCount === 0) bias = "LONG";
  else if (shortCount > 0 && longCount === 0) bias = "SHORT";
  else if (longCount > 0 && shortCount > 0) bias = "MIXED";

  return {
    openCount: positions.length,
    longCount,
    shortCount,
    bias,
    totalMarginUsdt: round2(totalMarginUsdt),
    totalNotionalUsdt: round2(totalNotionalUsdt),
    totalEstimatedRiskUsdt: round2(totalEstimatedRiskUsdt),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface LiveBriefingSnapshot {
  connected: boolean;
  error?: string;
  tradingMode?: "auto" | "manual";
  stats?: Record<string, unknown>;
  riskConfig?: unknown;
  portfolioContext?: PortfolioContext;
  openPositions?: Array<Record<string, unknown>>;
  recentClosedPositions?: Array<Record<string, unknown>>;
  pendingDrafts?: Array<Record<string, unknown>>;
  recentSignals?: Array<Record<string, unknown>>;
  discordSources?: Array<Record<string, unknown>>;
  accounts?: Array<Record<string, unknown>>;
  recentLogs?: Array<Record<string, unknown>>;
}

export async function loadLiveBriefingSnapshot(options?: {
  accountId?: string;
  channelId?: string;
  signalLimit?: number;
  logLimit?: number;
}): Promise<LiveBriefingSnapshot> {
  if (!process.env.MONGODB_URI) {
    return {
      connected: false,
      error: "MONGODB_URI is not set; returning memory-only briefing.",
    };
  }

  try {
    await connectDB();

    const signalLimit = Math.min(30, Math.max(1, options?.signalLimit ?? 15));
    const logLimit = Math.min(30, Math.max(1, options?.logLimit ?? 15));

    const [
      tradingMode,
      stats,
      riskConfig,
      openPositionsRaw,
      allPositionsRaw,
      pendingDraftsRaw,
      recentMessagesRaw,
      recentLogsRaw,
      discordSourcesRaw,
      accountsRaw,
    ] = await Promise.all([
      getTradingMode(),
      getStats(),
      resolveEffectiveRiskConfig({
        accountId: options?.accountId ?? null,
        channelId: options?.channelId ?? null,
      }),
      getOpenPositions(),
      getAllPositions(25),
      getPendingDrafts(),
      getRecentMessages(signalLimit),
      getRecentLogs(logLimit),
      DiscordSource.find({}, { token: 0, refreshToken: 0 }).sort({ createdAt: 1 }).lean(),
      Account.find(
        {},
        { credentials: 0, exchangeData: 0, sourceData: 0 },
      )
        .sort({ createdAt: 1 })
        .lean(),
    ]);

    const filteredOpen = options?.accountId
      ? openPositionsRaw.filter((p) => String(p.accountId || "") === options.accountId)
      : openPositionsRaw;

    const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
    const recentClosed = allPositionsRaw.filter((p) => {
      if (p.status !== "closed") return false;
      if (options?.accountId && String(p.accountId || "") !== options.accountId) return false;
      const closedTs = p.closedAt ? new Date(p.closedAt).getTime() : 0;
      return closedTs >= cutoff24h;
    });

    return {
      connected: true,
      tradingMode,
      stats,
      riskConfig,
      portfolioContext: buildPortfolioContext(filteredOpen),
      openPositions: filteredOpen.map((p) => ({
        id: String(p._id),
        accountId: p.accountId || null,
        symbol: p.symbol,
        side: p.side,
        entryPrice: p.entryPrice,
        currentPrice: p.currentPrice ?? null,
        quantity: p.quantity,
        leverage: p.leverage,
        margin: p.margin ?? null,
        stopLossPrice: p.stopLossPrice ?? null,
        takeProfitTargets: p.takeProfitTargets ?? [],
        pnl: p.pnl ?? 0,
        pnlUsd: p.pnlUsd ?? null,
        channelId: p.channelId ?? null,
        sourceName: p.sourceName ?? null,
        openedAt: p.openedAt,
      })),
      recentClosedPositions: recentClosed.map((p) => ({
        id: String(p._id),
        symbol: p.symbol,
        side: p.side,
        entryPrice: p.entryPrice,
        quantity: p.quantity,
        leverage: p.leverage,
        pnl: p.pnl ?? 0,
        pnlUsd: p.pnlUsd ?? null,
        closeReason: p.closeReason ?? null,
        openedAt: p.openedAt,
        closedAt: p.closedAt,
      })),
      pendingDrafts: pendingDraftsRaw.slice(0, 20).map((d) => ({
        id: String(d._id),
        accountId: d.accountId || null,
        channelId: d.channelId,
        messageId: d.messageId,
        author: d.author || null,
        action: d.action || null,
        symbol: d.symbol || null,
        side: d.side || null,
        entryPrice: d.entryPrice ?? null,
        stopLoss: d.stopLoss ?? null,
        takeProfitTargets: d.takeProfitTargets ?? [],
        leverage: d.leverage ?? null,
        confidence: d.confidence ?? null,
        reasoning: d.reasoning ?? null,
        sourceTimestamp: d.sourceTimestamp ?? d.createdAt,
      })),
      recentSignals: recentMessagesRaw.map((m) => ({
        accountId: m.accountId || null,
        channelId: m.channelId,
        messageId: m.messageId,
        author: m.author,
        content: m.content,
        signalType: m.signalType,
        status: m.status,
        sourceTimestamp: m.sourceTimestamp ?? m.createdAt,
      })),
      // Secrets stripped via projection (no token/refreshToken)
      discordSources: discordSourcesRaw.map((s) => ({
        id: String(s._id),
        name: s.name,
        method: s.method,
        channelIds: s.channelIds ?? [],
        isActive: s.isActive,
        lastFetchedAt: s.lastFetchedAt ?? null,
        consecutiveErrors: s.consecutiveErrors ?? 0,
      })),
      // Secrets stripped via projection (no credentials/exchangeData/sourceData)
      accounts: accountsRaw.map((a) => ({
        id: String(a._id),
        name: a.name,
        tradingPlatform: a.tradingPlatform ?? a.exchange ?? null,
        sourceType: a.sourceType ?? null,
        channelIds: a.channelIds ?? [],
        disabledChannelIds: a.disabledChannelIds ?? [],
        simulated: Boolean(a.simulated),
        isActive: Boolean(a.isActive),
      })),
      recentLogs: recentLogsRaw.map((l) => ({
        type: l.type,
        action: l.action,
        symbol: l.symbol ?? null,
        level: l.level ?? null,
        result: l.result ?? null,
        error: l.error ?? null,
        createdAt: l.createdAt,
      })),
    };
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function loadPositionDetail(positionId: string): Promise<Record<string, unknown> | null> {
  if (!process.env.MONGODB_URI) return null;
  await connectDB();
  const positions = await getAllPositions(100);
  const found = positions.find((p) => String(p._id) === positionId);
  if (!found) return null;
  return {
    id: String(found._id),
    accountId: found.accountId || null,
    symbol: found.symbol,
    side: found.side,
    entryPrice: found.entryPrice,
    currentPrice: found.currentPrice ?? null,
    quantity: found.quantity,
    leverage: found.leverage,
    margin: found.margin ?? null,
    stopLossPrice: found.stopLossPrice ?? null,
    takeProfitTargets: found.takeProfitTargets ?? [],
    pnl: found.pnl ?? 0,
    pnlUsd: found.pnlUsd ?? null,
    status: found.status,
    closeReason: found.closeReason ?? null,
    channelId: found.channelId ?? null,
    sourceName: found.sourceName ?? null,
    messageId: found.messageId ?? null,
    openedAt: found.openedAt,
    closedAt: found.closedAt ?? null,
  };
}
