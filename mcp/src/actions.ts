import { Account, connectDB } from "@copytrade/shared/lib/database/index";
import {
  buildExchangeCredentials,
  ExchangeFactory,
} from "@copytrade/shared/lib/exchange/ExchangeFactory";
import type { ExchangeClient } from "@copytrade/shared/lib/exchange/types";
import { resolveEffectiveRiskConfig } from "@copytrade/shared/lib/risk/index";
import { calculateRisk } from "@copytrade/shared/lib/risk/calc";
import { isDryRun, isTradingPaused, validateOpenOrder, validateSlNotWidened, type Side } from "./guardrails";

export function isAllowRealAccounts(): boolean {
  return (process.env.ALLOW_REAL_ACCOUNTS ?? "false").toLowerCase() === "true";
}

export function isDemoAccountRecord(account: {
  name?: string | null;
  simulated?: boolean | null;
}): boolean {
  if (account.simulated === true) return true;
  return /\b(demo|testnet|paper)\b/i.test(String(account.name ?? ""));
}

async function resolveDemoExchangeClient(accountId: string): Promise<{
  accountName: string;
  provider: string;
  isDemo: boolean;
  exchange: ExchangeClient;
}> {
  await connectDB();
  const account = await Account.findById(accountId).lean();
  if (!account) {
    throw new Error(`Account not found: ${accountId}`);
  }
  const isDemo = isDemoAccountRecord(account);
  if (!isDemo && !isAllowRealAccounts()) {
    throw new Error(
      `DEMO_ONLY LOCK: Refused action on non-demo account "${account.name}". Set ALLOW_REAL_ACCOUNTS=true only when explicitly approved.`,
    );
  }
  if (!account.isActive) {
    throw new Error(`Account "${account.name}" is inactive.`);
  }
  const provider = String(account.tradingPlatform ?? account.exchange ?? "paper");
  const creds = buildExchangeCredentials(
    provider,
    (account.exchangeData as Record<string, unknown>) || {},
    { proxyAffinityKey: accountId },
  );
  if (!creds) {
    throw new Error(`Could not build exchange credentials for account "${account.name}".`);
  }
  return {
    accountName: String(account.name),
    provider,
    isDemo,
    exchange: ExchangeFactory.getClientForAccount(creds),
  };
}

export async function executePlaceOrder(
  memoryDir: string,
  params: {
    accountId: string;
    symbol: string;
    side: "BUY" | "SELL";
    type: "MARKET" | "LIMIT";
    quantity: number;
    price?: number;
    leverage?: number;
    stopLossPrice: number;
    takeProfitPrice?: number;
    estimatedRiskPercent?: number;
  },
): Promise<Record<string, unknown>> {
  if (isTradingPaused(memoryDir)) {
    return { success: false, blocked: true, reason: "PAUSED: Kill switch is active." };
  }

  const ctx = await resolveDemoExchangeClient(params.accountId);
  const riskConfig = await resolveEffectiveRiskConfig({ accountId: params.accountId });
  const openPositions = await ctx.exchange.getOpenPositions();

  const estimatedRiskPercent = params.estimatedRiskPercent ?? riskConfig.riskPerTradePercent;
  const check = validateOpenOrder({
    memoryDir,
    stopLoss: params.stopLossPrice,
    openPositionsCount: openPositions.length,
    maxPositions: riskConfig.maxPositions,
    estimatedRiskPercent,
    maxRiskPerTradePercent: riskConfig.riskPerTradePercent,
  });

  if (!check.allowed) {
    return { success: false, blocked: true, reason: check.reason };
  }

  const payload = {
    accountId: params.accountId,
    accountName: ctx.accountName,
    provider: ctx.provider,
    isDemo: ctx.isDemo,
    symbol: params.symbol,
    side: params.side,
    type: params.type,
    quantity: params.quantity,
    price: params.price,
    leverage: params.leverage,
    stopLossPrice: params.stopLossPrice,
    takeProfitPrice: params.takeProfitPrice,
  };

  if (isDryRun()) {
    return { success: true, dryRun: true, wouldExecute: payload };
  }

  if (params.leverage && params.leverage > 0) {
    const cappedLev = Math.min(params.leverage, riskConfig.maxLeverage);
    try {
      await ctx.exchange.setLeverage(params.symbol, cappedLev);
    } catch {
      // Leverage may already be set.
    }
  }

  const result = await ctx.exchange.placeOrder({
    symbol: params.symbol,
    side: params.side,
    type: params.type,
    quantity: params.quantity,
    price: params.price,
    leverage: params.leverage ? Math.min(params.leverage, riskConfig.maxLeverage) : undefined,
    stopLossPrice: params.stopLossPrice,
    takeProfitPrice: params.takeProfitPrice,
  });

  // Guarantee physical SL/TP is actually attached on exchange after MARKET fill
  // (some exchange adapters like Bybit do not attach SL inline on market entry).
  let slOrderId: string | null = null;
  let tpOrderId: string | null = null;
  let protectionWarning: string | null = null;

  if (params.type === "MARKET") {
    const closeOrderSide: "BUY" | "SELL" = params.side === "BUY" ? "SELL" : "BUY";
    try {
      slOrderId = await ctx.exchange.placeStopLoss(
        params.symbol,
        params.stopLossPrice,
        params.stopLossPrice,
        closeOrderSide,
        params.quantity,
      );
    } catch (err) {
      protectionWarning = `SL attach failed: ${err instanceof Error ? err.message : String(err)}`;
    }

    if (params.takeProfitPrice && params.takeProfitPrice > 0) {
      try {
        tpOrderId = await ctx.exchange.placeTakeProfit(
          params.symbol,
          params.takeProfitPrice,
          params.takeProfitPrice,
          closeOrderSide,
          params.quantity,
        );
      } catch (err) {
        const msg = `TP attach failed: ${err instanceof Error ? err.message : String(err)}`;
        protectionWarning = protectionWarning ? `${protectionWarning}; ${msg}` : msg;
      }
    }
  }

  return {
    success: true,
    dryRun: false,
    accountName: ctx.accountName,
    isDemo: ctx.isDemo,
    result,
    slOrderId,
    tpOrderId,
    protectionWarning,
  };
}

export async function executeUpdateSlTp(
  memoryDir: string,
  params: {
    accountId: string;
    symbol: string;
    positionSide: Side;
    entryPrice: number;
    currentSl: number | null;
    newSl: number;
    newTp?: number;
    quantity: number;
  },
): Promise<Record<string, unknown>> {
  if (isTradingPaused(memoryDir)) {
    return { success: false, blocked: true, reason: "PAUSED: Kill switch is active." };
  }

  const slCheck = validateSlNotWidened({
    side: params.positionSide,
    entryPrice: params.entryPrice,
    currentSl: params.currentSl,
    newSl: params.newSl,
  });
  if (!slCheck.allowed) {
    return { success: false, blocked: true, reason: slCheck.reason };
  }

  const ctx = await resolveDemoExchangeClient(params.accountId);
  const closeOrderSide: "BUY" | "SELL" = params.positionSide === "LONG" ? "SELL" : "BUY";

  if (isDryRun()) {
    return {
      success: true,
      dryRun: true,
      wouldExecute: {
        accountName: ctx.accountName,
        isDemo: ctx.isDemo,
        symbol: params.symbol,
        closeOrderSide,
        newSl: params.newSl,
        newTp: params.newTp ?? null,
        quantity: params.quantity,
      },
    };
  }

  const slOrderId = await ctx.exchange.placeStopLoss(
    params.symbol,
    params.newSl,
    params.newSl,
    closeOrderSide,
    params.quantity,
  );

  let tpOrderId: string | null = null;
  if (params.newTp && params.newTp > 0) {
    tpOrderId = await ctx.exchange.placeTakeProfit(
      params.symbol,
      params.newTp,
      params.newTp,
      closeOrderSide,
      params.quantity,
    );
  }

  return {
    success: true,
    dryRun: false,
    accountName: ctx.accountName,
    isDemo: ctx.isDemo,
    slOrderId,
    tpOrderId,
  };
}

export async function executeClosePosition(
  memoryDir: string,
  params: {
    accountId: string;
    symbol: string;
    reason: string;
    quantity?: number;
  },
): Promise<Record<string, unknown>> {
  if (isTradingPaused(memoryDir)) {
    return { success: false, blocked: true, reason: "PAUSED: Kill switch is active." };
  }
  if (!params.reason.trim()) {
    return { success: false, blocked: true, reason: "Closing a position requires a non-empty reason." };
  }

  const ctx = await resolveDemoExchangeClient(params.accountId);
  if (isDryRun()) {
    return {
      success: true,
      dryRun: true,
      wouldExecute: {
        accountName: ctx.accountName,
        isDemo: ctx.isDemo,
        symbol: params.symbol,
        quantity: params.quantity ?? "all",
        reason: params.reason,
      },
    };
  }

  await ctx.exchange.closePosition(params.symbol, undefined, params.quantity);
  return {
    success: true,
    dryRun: false,
    accountName: ctx.accountName,
    isDemo: ctx.isDemo,
    symbol: params.symbol,
    quantity: params.quantity ?? "all",
    reason: params.reason,
  };
}

export async function loadAccountBalance(accountId: string): Promise<Record<string, unknown>> {
  const ctx = await resolveDemoExchangeClient(accountId);
  // Sequential calls avoid proxy/Bybit Demo rate-limit bursts that can return empty wallet payloads.
  let balance = await ctx.exchange.getAccountInfo();
  if (balance.totalBalance === 0) {
    await new Promise((r) => setTimeout(r, 400));
    balance = await ctx.exchange.getAccountInfo();
  }
  const openPositions = await ctx.exchange.getOpenPositions();
  return {
    accountId,
    accountName: ctx.accountName,
    provider: ctx.provider,
    isDemo: ctx.isDemo,
    balance,
    openPositionsCount: openPositions.length,
    openPositions,
  };
}

export async function loadOpenOrders(
  accountId: string,
  symbol?: string,
): Promise<Record<string, unknown>> {
  const ctx = await resolveDemoExchangeClient(accountId);
  const [openOrders, algoOrders] = await Promise.all([
    ctx.exchange.getOpenOrders(symbol),
    ctx.exchange.getAlgoOrders(symbol),
  ]);
  return {
    accountId,
    accountName: ctx.accountName,
    provider: ctx.provider,
    isDemo: ctx.isDemo,
    symbol: symbol ?? "ALL",
    openOrders,
    algoOrders,
  };
}

export async function executeCancelOrder(
  memoryDir: string,
  params: {
    accountId: string;
    symbol: string;
    orderId: string;
    reason?: string;
  },
): Promise<Record<string, unknown>> {
  if (isTradingPaused(memoryDir)) {
    return { success: false, blocked: true, reason: "PAUSED: Kill switch is active." };
  }
  const ctx = await resolveDemoExchangeClient(params.accountId);
  if (isDryRun()) {
    return {
      success: true,
      dryRun: true,
      wouldExecute: {
        accountName: ctx.accountName,
        isDemo: ctx.isDemo,
        symbol: params.symbol,
        orderId: params.orderId,
        reason: params.reason ?? "Cancelled by agent",
      },
    };
  }
  const cancelled = await ctx.exchange.cancelOrder(params.orderId, params.symbol);
  return {
    success: cancelled,
    dryRun: false,
    accountName: ctx.accountName,
    isDemo: ctx.isDemo,
    symbol: params.symbol,
    orderId: params.orderId,
    reason: params.reason ?? "Cancelled by agent",
  };
}

export async function calculatePositionSize(params: {
  accountId: string;
  symbol: string;
  entryPrice: number;
  stopLossPrice: number;
}): Promise<Record<string, unknown>> {
  const symbol = params.symbol.trim().toUpperCase();
  const ctx = await resolveDemoExchangeClient(params.accountId);
  const [balance, riskConfig, specs] = await Promise.all([
    ctx.exchange.getAccountInfo(),
    resolveEffectiveRiskConfig({ accountId: params.accountId }),
    ctx.exchange.getInstrumentSpecs(symbol),
  ]);

  const effectiveBalance = balance.availableBalance > 0 ? balance.availableBalance : balance.totalBalance;
  const calc = calculateRisk({
    accountBalance: effectiveBalance,
    riskPerTradePercent: riskConfig.riskPerTradePercent,
    entryPrice: params.entryPrice,
    stopLossPrice: params.stopLossPrice,
    minLeverage: riskConfig.minLeverage,
    maxLeverage: riskConfig.maxLeverage,
  });

  // Floor quantity to exchange lotSz so we never overshoot risk or violate step size
  const lotSz = specs.lotSz > 0 ? specs.lotSz : 0.001;
  const flooredQty = Math.floor(calc.quantity / lotSz) * lotSz;
  const roundedQty = Number(flooredQty.toFixed(Math.max(0, specs.qtyDecimals ?? 6)));
  const meetsMinOrder = roundedQty >= (specs.minSz || 0);
  const estimatedRiskUsdt = Math.abs(params.entryPrice - params.stopLossPrice) * roundedQty;

  return {
    accountId: params.accountId,
    accountName: ctx.accountName,
    symbol,
    isDemo: ctx.isDemo,
    effectiveBalanceUsed: effectiveBalance,
    riskPerTradePercent: riskConfig.riskPerTradePercent,
    entryPrice: params.entryPrice,
    stopLossPrice: params.stopLossPrice,
    rawQuantity: calc.quantity,
    quantity: roundedQty,
    leverage: calc.leverage,
    marginUsdt: Math.round(calc.marginUsdt * 100) / 100,
    notionalSizeUsdt: Math.round(calc.notionalSize * 100) / 100,
    slDistancePercent: Math.round(calc.slDistancePercent * 10000) / 100,
    estimatedRiskUsdt: Math.round(estimatedRiskUsdt * 100) / 100,
    instrumentSpecs: {
      lotSz: specs.lotSz,
      minSz: specs.minSz,
      minNotional: specs.minNotional ?? null,
      tickSz: specs.tickSz,
      maxLeverage: specs.maxLeverage ?? null,
    },
    meetsMinOrder,
    note: meetsMinOrder
      ? "Ready for place_order (verify macro & SMC/SNR checklist first)."
      : `Calculated quantity (${roundedQty}) is below exchange minSz (${specs.minSz}). Skip trade or adjust balance/SL distance.`,
  };
}
