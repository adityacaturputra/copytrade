import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isDemoAccountRecord } from "./actions";
import { buildPortfolioContext } from "./data";
import { validateOpenOrder, validateSlNotWidened } from "./guardrails";
import { calcMacd, calcRsi14, calcStochastic14_3_3 } from "./market";
import { updateWatchlist, upsertPositionPlan } from "./memory";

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

  it("updates watchlist.md cleanly and enforces max 3 active items", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-watchlist-"));
    try {
      const sampleItem = (sym: string) => ({
        symbolBias: `${sym} / Short`,
        source: "Autonomous Scan",
        status: "Waiting sweep",
        trigger: "Sweep high + H1 CHoCH",
        invalidation: "H4 close above high",
        expireAt: "2026-12-25 18:00 WIB",
      });

      expect(() =>
        updateWatchlist(tmpDir, [
          sampleItem("BTCUSDT"),
          sampleItem("ETHUSDT"),
          sampleItem("XAUTUSDT"),
          sampleItem("SOLUSDT"),
        ]),
      ).toThrow(/exceed 3/i);

      const res = updateWatchlist(tmpDir, [sampleItem("BTCUSDT"), sampleItem("ETHUSDT")]);
      expect(res.count).toBe(2);
      const written = fs.readFileSync(res.path, "utf8");
      expect(written).toContain("BTCUSDT / Short");
      expect(written).toContain("ETHUSDT / Short");

      const cleared = updateWatchlist(tmpDir, []);
      expect(cleared.count).toBe(0);
      expect(fs.readFileSync(cleared.path, "utf8")).toContain("*(kosong)*");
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

  it("computes RSI(14), MACD(12,26,9), and Stochastic(14,3,3) deterministically", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + i * 0.5 + Math.sin(i / 2) * 1.5);
    const klines = closes.map((c, i) => ({
      time: 1700000000000 + i * 3600000,
      open: c - 0.3,
      high: c + 0.8,
      low: c - 0.8,
      close: c,
      volume: 100,
    }));

    const rsi = calcRsi14(closes);
    expect(rsi).not.toBeNull();
    expect(rsi!).toBeGreaterThan(0);
    expect(rsi!).toBeLessThanOrEqual(100);

    const macd = calcMacd(closes);
    expect(macd).not.toBeNull();
    expect(["BULLISH", "BEARISH", "NONE"]).toContain(macd!.cross);

    const stoch = calcStochastic14_3_3(klines);
    expect(stoch).not.toBeNull();
    expect(stoch!.k).toBeGreaterThanOrEqual(0);
    expect(stoch!.k).toBeLessThanOrEqual(100);
  });
});
