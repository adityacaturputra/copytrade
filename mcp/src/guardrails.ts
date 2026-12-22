import fs from "node:fs";
import path from "node:path";

export type Side = "LONG" | "SHORT";

export interface GuardrailCheckResult {
  allowed: boolean;
  reason?: string;
}

export function isDryRun(): boolean {
  return (process.env.DRY_RUN ?? "true").toLowerCase() !== "false";
}

export function isTradingPaused(memoryDir: string): boolean {
  if ((process.env.TRADING_PAUSED ?? "false").toLowerCase() === "true") {
    return true;
  }
  return fs.existsSync(path.join(memoryDir, "PAUSE"));
}

export function validateSlNotWidened(params: {
  side: Side;
  entryPrice: number;
  currentSl: number | null;
  newSl: number;
}): GuardrailCheckResult {
  const { side, entryPrice, currentSl, newSl } = params;

  if (!Number.isFinite(newSl) || newSl <= 0) {
    return { allowed: false, reason: "Stop Loss must be a positive number." };
  }

  if (currentSl === null || !Number.isFinite(currentSl)) {
    return { allowed: true };
  }

  if (side === "LONG" && newSl < currentSl) {
    return {
      allowed: false,
      reason: `Refused to widen LONG Stop Loss from ${currentSl} to ${newSl} (entry ${entryPrice}).`,
    };
  }

  if (side === "SHORT" && newSl > currentSl) {
    return {
      allowed: false,
      reason: `Refused to widen SHORT Stop Loss from ${currentSl} to ${newSl} (entry ${entryPrice}).`,
    };
  }

  return { allowed: true };
}

export function validateOpenOrder(params: {
  memoryDir: string;
  stopLoss?: number | null;
  openPositionsCount: number;
  maxPositions: number;
  estimatedRiskPercent: number;
  maxRiskPerTradePercent: number;
}): GuardrailCheckResult {
  if (isTradingPaused(params.memoryDir)) {
    return { allowed: false, reason: "PAUSED: Kill switch is active." };
  }

  if (!params.stopLoss || !Number.isFinite(params.stopLoss) || params.stopLoss <= 0) {
    return { allowed: false, reason: "Refused to open order without a valid physical Stop Loss." };
  }

  if (params.maxPositions > 0 && params.openPositionsCount >= params.maxPositions) {
    return {
      allowed: false,
      reason: `Max open positions reached (${params.openPositionsCount}/${params.maxPositions}).`,
    };
  }

  if (params.estimatedRiskPercent > params.maxRiskPerTradePercent) {
    return {
      allowed: false,
      reason: `Estimated risk ${params.estimatedRiskPercent}% exceeds cap ${params.maxRiskPerTradePercent}%.`,
    };
  }

  return { allowed: true };
}
