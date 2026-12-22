import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isDemoAccountRecord } from "./actions";
import { buildPortfolioContext } from "./data";
import { validateOpenOrder, validateSlNotWidened } from "./guardrails";
import { upsertPositionPlan } from "./memory";

describe("copytrade-mcp guardrails", () => {
  it("allows tightening LONG stop loss and rejects widening it", () => {
    expect(
      validateSlNotWidened({ side: "LONG", entryPrice: 100, currentSl: 95, newSl: 98 }),
    ).toEqual({ allowed: true });

    expect(
      validateSlNotWidened({ side: "LONG", entryPrice: 100, currentSl: 95, newSl: 92 }).allowed,
    ).toBe(false);
  });

  it("allows tightening SHORT stop loss and rejects widening it", () => {
    expect(
      validateSlNotWidened({ side: "SHORT", entryPrice: 100, currentSl: 105, newSl: 102 }),
    ).toEqual({ allowed: true });

    expect(
      validateSlNotWidened({ side: "SHORT", entryPrice: 100, currentSl: 105, newSl: 108 }).allowed,
    ).toBe(false);
  });

  it("rejects opening an order without stop loss or beyond limits", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-test-"));
    try {
      expect(
        validateOpenOrder({
          memoryDir: tmpDir,
          stopLoss: null,
          openPositionsCount: 0,
          maxPositions: 5,
          estimatedRiskPercent: 1,
          maxRiskPerTradePercent: 2,
        }).allowed,
      ).toBe(false);

      expect(
        validateOpenOrder({
          memoryDir: tmpDir,
          stopLoss: 95,
          openPositionsCount: 5,
          maxPositions: 5,
          estimatedRiskPercent: 1,
          maxRiskPerTradePercent: 2,
        }).allowed,
      ).toBe(false);

      expect(
        validateOpenOrder({
          memoryDir: tmpDir,
          stopLoss: 95,
          openPositionsCount: 1,
          maxPositions: 5,
          estimatedRiskPercent: 3,
          maxRiskPerTradePercent: 2,
        }).allowed,
      ).toBe(false);

      expect(
        validateOpenOrder({
          memoryDir: tmpDir,
          stopLoss: 95,
          openPositionsCount: 1,
          maxPositions: 5,
          estimatedRiskPercent: 1,
          maxRiskPerTradePercent: 2,
        }),
      ).toEqual({ allowed: true });

      fs.writeFileSync(path.join(tmpDir, "PAUSE"), "");
      expect(
        validateOpenOrder({
          memoryDir: tmpDir,
          stopLoss: 95,
          openPositionsCount: 0,
          maxPositions: 5,
          estimatedRiskPercent: 1,
          maxRiskPerTradePercent: 2,
        }).allowed,
      ).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("computes PortfolioContext bias and estimated risk", () => {
    const ctx = buildPortfolioContext([
      { side: "LONG", entryPrice: 100, stopLossPrice: 95, quantity: 2, leverage: 10 },
      { side: "LONG", entryPrice: 200, stopLossPrice: 190, quantity: 1, leverage: 5 },
    ]);
    expect(ctx.openCount).toBe(2);
    expect(ctx.longCount).toBe(2);
    expect(ctx.shortCount).toBe(0);
    expect(ctx.bias).toBe("LONG");
    expect(ctx.totalEstimatedRiskUsdt).toBe(20);
  });

  it("requires Counter-Thesis when upserting a position plan", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-plan-"));
    try {
      expect(() => upsertPositionPlan(tmpDir, "pos-1", "# Plan without counter")).toThrow(
        /Counter-Thesis/i,
      );
      const saved = upsertPositionPlan(
        tmpDir,
        "pos-1",
        "# Plan\n- **Counter-Thesis:** Break below H4 OB invalidates setup.",
      );
      expect(fs.existsSync(saved.path)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("identifies Demo vs Real accounts for the DEMO_ONLY safety lock", () => {
    expect(isDemoAccountRecord({ name: "Cryptocium - Bybit - Demo", simulated: false })).toBe(true);
    expect(isDemoAccountRecord({ name: "Paper Account", simulated: true })).toBe(true);
    expect(isDemoAccountRecord({ name: "Bybit Testnet", simulated: false })).toBe(true);
    expect(isDemoAccountRecord({ name: "Cryptocium - Bybit - Real", simulated: false })).toBe(false);
    expect(isDemoAccountRecord({ name: "Main Live", simulated: false })).toBe(false);
  });
});
