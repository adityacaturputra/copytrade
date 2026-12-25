import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import dotenv from "dotenv";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import {
  calculatePositionSize,
  executeCancelOrder,
  executeClosePosition,
  executePlaceOrder,
  executeUpdateSlTp,
  isAllowRealAccounts,
  loadAccountBalance,
  loadOpenOrders,
} from "./actions";
import { loadLiveBriefingSnapshot, loadPositionDetail } from "./data";
import { loadMacroContext, loadMarketSnapshot } from "./market";
import { renderDailyReportHtml, saveReportToDisk, type ReportPayload } from "./report";
import { isDryRun, isTradingPaused, validateOpenOrder, validateSlNotWidened, type Side } from "./guardrails";
import {
  appendLessonLearned,
  archiveClosedTrade,
  readMemorySnapshot,
  resolveMemoryDir,
  updateWatchlist,
  upsertPositionPlan,
  type WatchlistItem,
} from "./memory";

// Load repo root .env without overriding existing process env vars
for (const envCandidate of [
  path.resolve(__dirname, "..", "..", ".env"),
  path.resolve(__dirname, "..", ".env"),
]) {
  if (fs.existsSync(envCandidate)) {
    dotenv.config({ path: envCandidate, override: false });
  }
}

const memoryDir = resolveMemoryDir();

const TOOL_DEFINITIONS = [
  {
    name: "get_hourly_briefing",
    description:
      "Coarse-grained briefing combining memory/*.md, kill switch status, effective RiskSettings (global -> account -> source_chat), PortfolioContext, open/closed positions, Discord/Telegram signals, and pending drafts.",
    inputSchema: {
      type: "object",
      properties: {
        accountId: { type: "string" },
        channelId: { type: "string" },
        includeLive: { type: "boolean", default: true },
        signalLimit: { type: "number", minimum: 1, maximum: 30, default: 15 },
        logLimit: { type: "number", minimum: 1, maximum: 30, default: 15 },
      },
    },
  },
  {
    name: "get_position_detail",
    description: "Get live DB detail for a specific position alongside its memory/plans/<position_id>.md file.",
    inputSchema: {
      type: "object",
      required: ["positionId"],
      properties: {
        positionId: { type: "string" },
      },
    },
  },
  {
    name: "upsert_position_plan",
    description: "Create or update memory/plans/<position_id>.md (enforces Counter-Thesis requirement).",
    inputSchema: {
      type: "object",
      required: ["positionId", "content"],
      properties: {
        positionId: { type: "string" },
        content: { type: "string" },
      },
    },
  },
  {
    name: "archive_closed_trade",
    description: "Archive a closed plan into memory/journal/YYYY-MM/<YYYY-MM-DD>-<position_id>.md.",
    inputSchema: {
      type: "object",
      required: ["positionId", "closedDate", "evaluationMarkdown"],
      properties: {
        positionId: { type: "string" },
        closedDate: { type: "string", description: "YYYY-MM-DD" },
        evaluationMarkdown: { type: "string" },
      },
    },
  },
  {
    name: "append_lesson_learned",
    description: "Append one concise rule row to memory/lessons-learned.md.",
    inputSchema: {
      type: "object",
      required: ["date", "tag", "rootCause", "rule"],
      properties: {
        date: { type: "string", description: "YYYY-MM-DD" },
        tag: { type: "string" },
        rootCause: { type: "string" },
        rule: { type: "string" },
      },
    },
  },
  {
    name: "update_watchlist",
    description:
      "Replace active pre-trade candidates in memory/watchlist.md (enforces max 3 active items with TTL; pass empty array to clear).",
    inputSchema: {
      type: "object",
      required: ["items"],
      properties: {
        items: {
          type: "array",
          maxItems: 3,
          items: {
            type: "object",
            required: ["symbolBias", "source", "status", "trigger", "invalidation", "expireAt"],
            properties: {
              symbolBias: { type: "string" },
              source: { type: "string" },
              status: { type: "string" },
              trigger: { type: "string" },
              invalidation: { type: "string" },
              expireAt: { type: "string", description: "WIB expiry timestamp, e.g. 2026-12-25 18:00 WIB" },
            },
          },
        },
      },
    },
  },
  {
    name: "check_guardrail_sl_update",
    description: "Deterministic validation before tightening/updating Stop Loss (refuses widening SL away from entry).",
    inputSchema: {
      type: "object",
      required: ["side", "entryPrice", "currentSl", "newSl"],
      properties: {
        side: { type: "string", enum: ["LONG", "SHORT"] },
        entryPrice: { type: "number" },
        currentSl: { type: ["number", "null"] },
        newSl: { type: "number" },
      },
    },
  },
  {
    name: "check_guardrail_open_order",
    description:
      "Deterministic validation before opening a new trade (requires SL, checks maxPositions & maxRiskPerTradePercent).",
    inputSchema: {
      type: "object",
      required: ["openPositionsCount", "maxPositions", "estimatedRiskPercent", "maxRiskPerTradePercent"],
      properties: {
        stopLoss: { type: ["number", "null"] },
        openPositionsCount: { type: "number" },
        maxPositions: { type: "number" },
        estimatedRiskPercent: { type: "number" },
        maxRiskPerTradePercent: { type: "number" },
      },
    },
  },
  {
    name: "place_order",
    description:
      "Open a new MARKET or LIMIT order with mandatory physical Stop Loss. Protected by DEMO_ONLY lock (refuses Real accounts unless ALLOW_REAL_ACCOUNTS=true), PAUSE kill switch, and DRY_RUN mode.",
    inputSchema: {
      type: "object",
      required: ["accountId", "symbol", "side", "type", "quantity", "stopLossPrice"],
      properties: {
        accountId: { type: "string" },
        symbol: { type: "string" },
        side: { type: "string", enum: ["BUY", "SELL"] },
        type: { type: "string", enum: ["MARKET", "LIMIT"] },
        quantity: { type: "number" },
        price: { type: "number" },
        leverage: { type: "number" },
        stopLossPrice: { type: "number" },
        takeProfitPrice: { type: "number" },
        estimatedRiskPercent: { type: "number" },
      },
    },
  },
  {
    name: "update_sl_tp",
    description:
      "Update/tighten Stop Loss and optional Take Profit on an open position. Refuses widening SL away from entry and enforces DEMO_ONLY lock.",
    inputSchema: {
      type: "object",
      required: ["accountId", "symbol", "positionSide", "entryPrice", "currentSl", "newSl", "quantity"],
      properties: {
        accountId: { type: "string" },
        symbol: { type: "string" },
        positionSide: { type: "string", enum: ["LONG", "SHORT"] },
        entryPrice: { type: "number" },
        currentSl: { type: ["number", "null"] },
        newSl: { type: "number" },
        newTp: { type: "number" },
        quantity: { type: "number" },
      },
    },
  },
  {
    name: "close_position",
    description:
      "Close an open position (full or partial) with mandatory reason. Enforces DEMO_ONLY lock, PAUSE kill switch, and DRY_RUN mode.",
    inputSchema: {
      type: "object",
      required: ["accountId", "symbol", "reason"],
      properties: {
        accountId: { type: "string" },
        symbol: { type: "string" },
        reason: { type: "string" },
        quantity: { type: "number" },
      },
    },
  },
  {
    name: "get_market_snapshot",
    description:
      "Fetch live ticker + W1 (32 candles, 52w range), D1 (120 candles, 180d range), H4, H1, and M15 (POI filter) candles with deterministic RSI(14), MACD(12,26,9), Stochastic(14,3,3), recent swing high/low, and full-window periodHigh/periodLow.",
    inputSchema: {
      type: "object",
      required: ["symbol"],
      properties: {
        symbol: { type: "string" },
        accountId: { type: "string" },
      },
    },
  },
  {
    name: "get_macro_context",
    description:
      "Fetch macro risk filter: Crypto Fear & Greed Index (Alternative.me), Bybit public Funding Rate / OI / 24h change, High-Impact USD Economic Calendar (ForexFactory weekly JSON with eventRisk flag), and Top 5 Crypto Headlines (Cointelegraph RSS).",
    inputSchema: {
      type: "object",
      properties: {
        symbols: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "get_account_balance",
    description:
      "Fetch live wallet balance and open positions directly from the exchange (DEMO_ONLY lock active).",
    inputSchema: {
      type: "object",
      required: ["accountId"],
      properties: {
        accountId: { type: "string" },
      },
    },
  },
  {
    name: "get_open_orders",
    description:
      "Fetch live pending limit orders and TP/SL algo orders directly from the exchange (DEMO_ONLY lock active).",
    inputSchema: {
      type: "object",
      required: ["accountId"],
      properties: {
        accountId: { type: "string" },
        symbol: { type: "string" },
      },
    },
  },
  {
    name: "cancel_order",
    description:
      "Cancel a pending limit order on the exchange. Enforces DEMO_ONLY lock, PAUSE kill switch, and DRY_RUN mode.",
    inputSchema: {
      type: "object",
      required: ["accountId", "symbol", "orderId"],
      properties: {
        accountId: { type: "string" },
        symbol: { type: "string" },
        orderId: { type: "string" },
        reason: { type: "string" },
      },
    },
  },
  {
    name: "calculate_position_size",
    description:
      "Deterministic position sizing using @copytrade/shared calculateRisk(), live effective RiskSettings, Demo exchange balance, and exchange lotSz/minSz specs.",
    inputSchema: {
      type: "object",
      required: ["accountId", "symbol", "entryPrice", "stopLossPrice"],
      properties: {
        accountId: { type: "string" },
        symbol: { type: "string" },
        entryPrice: { type: "number" },
        stopLossPrice: { type: "number" },
      },
    },
  },
] as const;

function textResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function asString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid or missing string parameter: ${field}`);
  }
  return value.trim();
}

function asNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Invalid or missing numeric parameter: ${field}`);
  }
  return value;
}

function createMcpServer(): Server {
  const server = new Server(
    { name: "copytrade-mcp", version: "0.2.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOL_DEFINITIONS.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const name = request.params.name;
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;

    switch (name) {
      case "get_hourly_briefing": {
        const memory = readMemorySnapshot(memoryDir);
        const paused = isTradingPaused(memoryDir);
        const includeLive = args.includeLive !== false;
        const live = includeLive
          ? await loadLiveBriefingSnapshot({
              accountId: typeof args.accountId === "string" ? args.accountId : undefined,
              channelId: typeof args.channelId === "string" ? args.channelId : undefined,
              signalLimit: typeof args.signalLimit === "number" ? args.signalLimit : 15,
              logLimit: typeof args.logLimit === "number" ? args.logLimit : 15,
            })
          : null;
        return textResult({ paused, dryRun: isDryRun(), demoOnly: !isAllowRealAccounts(), memory, live });
      }

      case "get_position_detail": {
        const positionId = asString(args.positionId, "positionId");
        const memory = readMemorySnapshot(memoryDir);
        const live = await loadPositionDetail(positionId);
        return textResult({
          positionId,
          live,
          planMarkdown: memory.activePlans[positionId] ?? null,
        });
      }

      case "upsert_position_plan": {
        if (isTradingPaused(memoryDir)) return textResult("PAUSED");
        const positionId = asString(args.positionId, "positionId");
        const content = asString(args.content, "content");
        return textResult({ success: true, ...upsertPositionPlan(memoryDir, positionId, content) });
      }

      case "archive_closed_trade": {
        const positionId = asString(args.positionId, "positionId");
        const closedDate = asString(args.closedDate, "closedDate");
        const evaluationMarkdown = asString(args.evaluationMarkdown, "evaluationMarkdown");
        return textResult({
          success: true,
          ...archiveClosedTrade({ memoryDir, positionId, closedDate, evaluationMarkdown }),
        });
      }

      case "append_lesson_learned": {
        const date = asString(args.date, "date");
        const tag = asString(args.tag, "tag");
        const rootCause = asString(args.rootCause, "rootCause");
        const rule = asString(args.rule, "rule");
        return textResult({
          success: true,
          ...appendLessonLearned({ memoryDir, date, tag, rootCause, rule }),
        });
      }

      case "update_watchlist": {
        if (isTradingPaused(memoryDir)) return textResult("PAUSED");
        if (!Array.isArray(args.items)) {
          throw new Error("Invalid or missing array parameter: items");
        }
        const items: WatchlistItem[] = args.items.map((raw, idx) => {
          if (!raw || typeof raw !== "object") {
            throw new Error(`Invalid watchlist item at index ${idx}`);
          }
          const rec = raw as Record<string, unknown>;
          return {
            symbolBias: asString(rec.symbolBias, `items[${idx}].symbolBias`),
            source: asString(rec.source, `items[${idx}].source`),
            status: asString(rec.status, `items[${idx}].status`),
            trigger: asString(rec.trigger, `items[${idx}].trigger`),
            invalidation: asString(rec.invalidation, `items[${idx}].invalidation`),
            expireAt: asString(rec.expireAt, `items[${idx}].expireAt`),
          };
        });
        return textResult({
          success: true,
          ...updateWatchlist(memoryDir, items),
        });
      }

      case "check_guardrail_sl_update": {
        const sideRaw = asString(args.side, "side");
        if (sideRaw !== "LONG" && sideRaw !== "SHORT") {
          throw new Error("side must be LONG or SHORT");
        }
        const entryPrice = asNumber(args.entryPrice, "entryPrice");
        const currentSl = args.currentSl === null ? null : asNumber(args.currentSl, "currentSl");
        const newSl = asNumber(args.newSl, "newSl");
        return textResult({
          dryRun: isDryRun(),
          ...validateSlNotWidened({ side: sideRaw as Side, entryPrice, currentSl, newSl }),
        });
      }

      case "check_guardrail_open_order": {
        const stopLoss =
          args.stopLoss === undefined || args.stopLoss === null
            ? null
            : asNumber(args.stopLoss, "stopLoss");
        return textResult({
          dryRun: isDryRun(),
          ...validateOpenOrder({
            memoryDir,
            stopLoss,
            openPositionsCount: asNumber(args.openPositionsCount, "openPositionsCount"),
            maxPositions: asNumber(args.maxPositions, "maxPositions"),
            estimatedRiskPercent: asNumber(args.estimatedRiskPercent, "estimatedRiskPercent"),
            maxRiskPerTradePercent: asNumber(args.maxRiskPerTradePercent, "maxRiskPerTradePercent"),
          }),
        });
      }

      case "place_order": {
        const sideRaw = asString(args.side, "side");
        const typeRaw = asString(args.type, "type");
        if (sideRaw !== "BUY" && sideRaw !== "SELL") throw new Error("side must be BUY or SELL");
        if (typeRaw !== "MARKET" && typeRaw !== "LIMIT") throw new Error("type must be MARKET or LIMIT");
        return textResult(
          await executePlaceOrder(memoryDir, {
            accountId: asString(args.accountId, "accountId"),
            symbol: asString(args.symbol, "symbol"),
            side: sideRaw,
            type: typeRaw,
            quantity: asNumber(args.quantity, "quantity"),
            price: typeof args.price === "number" ? args.price : undefined,
            leverage: typeof args.leverage === "number" ? args.leverage : undefined,
            stopLossPrice: asNumber(args.stopLossPrice, "stopLossPrice"),
            takeProfitPrice: typeof args.takeProfitPrice === "number" ? args.takeProfitPrice : undefined,
            estimatedRiskPercent:
              typeof args.estimatedRiskPercent === "number" ? args.estimatedRiskPercent : undefined,
          }),
        );
      }

      case "update_sl_tp": {
        const posSideRaw = asString(args.positionSide, "positionSide");
        if (posSideRaw !== "LONG" && posSideRaw !== "SHORT") {
          throw new Error("positionSide must be LONG or SHORT");
        }
        return textResult(
          await executeUpdateSlTp(memoryDir, {
            accountId: asString(args.accountId, "accountId"),
            symbol: asString(args.symbol, "symbol"),
            positionSide: posSideRaw as Side,
            entryPrice: asNumber(args.entryPrice, "entryPrice"),
            currentSl: args.currentSl === null ? null : asNumber(args.currentSl, "currentSl"),
            newSl: asNumber(args.newSl, "newSl"),
            newTp: typeof args.newTp === "number" ? args.newTp : undefined,
            quantity: asNumber(args.quantity, "quantity"),
          }),
        );
      }

      case "close_position": {
        return textResult(
          await executeClosePosition(memoryDir, {
            accountId: asString(args.accountId, "accountId"),
            symbol: asString(args.symbol, "symbol"),
            reason: asString(args.reason, "reason"),
            quantity: typeof args.quantity === "number" ? args.quantity : undefined,
          }),
        );
      }

      case "get_market_snapshot": {
        return textResult(
          await loadMarketSnapshot({
            symbol: asString(args.symbol, "symbol"),
            accountId: typeof args.accountId === "string" ? args.accountId : undefined,
          }),
        );
      }

      case "get_macro_context": {
        const symbols = Array.isArray(args.symbols)
          ? args.symbols.filter((s): s is string => typeof s === "string")
          : undefined;
        return textResult(await loadMacroContext(symbols));
      }

      case "get_account_balance": {
        return textResult(await loadAccountBalance(asString(args.accountId, "accountId")));
      }

      case "get_open_orders": {
        return textResult(
          await loadOpenOrders(
            asString(args.accountId, "accountId"),
            typeof args.symbol === "string" ? args.symbol : undefined,
          ),
        );
      }

      case "cancel_order": {
        return textResult(
          await executeCancelOrder(memoryDir, {
            accountId: asString(args.accountId, "accountId"),
            symbol: asString(args.symbol, "symbol"),
            orderId: asString(args.orderId, "orderId"),
            reason: typeof args.reason === "string" ? args.reason : undefined,
          }),
        );
      }

      case "calculate_position_size": {
        return textResult(
          await calculatePositionSize({
            accountId: asString(args.accountId, "accountId"),
            symbol: asString(args.symbol, "symbol"),
            entryPrice: asNumber(args.entryPrice, "entryPrice"),
            stopLossPrice: asNumber(args.stopLossPrice, "stopLossPrice"),
          }),
        );
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  });

  return server;
}

function verifyBearerToken(req: http.IncomingMessage, expectedToken: string): boolean {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim() === expectedToken;
  }
  return false;
}

function verifyReportAuth(req: http.IncomingMessage, expectedToken: string): boolean {
  if (verifyBearerToken(req, expectedToken)) return true;
  try {
    const u = new URL(req.url ?? "/", "http://127.0.0.1");
    const qToken = u.searchParams.get("token")?.trim();
    if (qToken && qToken === expectedToken) return true;
  } catch {
    // ignore invalid URL
  }
  return false;
}

function getWibParts() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour ?? 0);
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    wibTime: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`,
    sessionActive: hour >= 14 && hour < 23,
  };
}

async function buildLiveReportHtml(): Promise<{ html: string; savedPath: string }> {
  const memory = readMemorySnapshot(memoryDir);
  const live = await loadLiveBriefingSnapshot({ signalLimit: 10, logLimit: 10 });
  const macro = (await loadMacroContext(["BTCUSDT", "ETHUSDT", "XAUTUSDT"])) as ReportPayload["macro"];
  const [btcSnap, ethSnap, xautSnap] = await Promise.all([
    loadMarketSnapshot({ symbol: "BTCUSDT" }),
    loadMarketSnapshot({ symbol: "ETHUSDT" }),
    loadMarketSnapshot({ symbol: "XAUTUSDT" }),
  ]);

  const activeAccounts = ((live.accounts as Array<{ id: string; name: string; isActive: boolean }>) ?? []).filter(
    (a) => a.isActive,
  );
  const accountBalances: ReportPayload["accounts"] = [];
  for (const acc of activeAccounts) {
    try {
      const bal = await loadAccountBalance(acc.id);
      accountBalances.push({
        name: String(bal.accountName ?? acc.name),
        totalBalance: Number((bal.balance as { totalBalance?: number } | undefined)?.totalBalance ?? 0),
        openPositionsCount: Number(bal.openPositionsCount ?? 0),
        isDemo: Boolean(bal.isDemo),
      });
    } catch {
      accountBalances.push({ name: acc.name, totalBalance: 0, openPositionsCount: 0, isDemo: true });
    }
  }

  const wib = getWibParts();
  const payload: ReportPayload = {
    generatedAt: new Date().toISOString(),
    paused: isTradingPaused(memoryDir),
    dryRun: isDryRun(),
    demoOnly: !isAllowRealAccounts(),
    sessionActive: wib.sessionActive,
    wibTime: wib.wibTime,
    stats: (live.stats as Record<string, unknown>) ?? {},
    riskConfig: (live.riskConfig as Record<string, unknown>) ?? {},
    portfolioContext: (live.portfolioContext as unknown as Record<string, unknown>) ?? {},
    accounts: accountBalances,
    recentSignals: (live.recentSignals as ReportPayload["recentSignals"]) ?? [],
    macro,
    markets: [
      btcSnap as unknown as ReportPayload["markets"][number],
      ethSnap as unknown as ReportPayload["markets"][number],
      xautSnap as unknown as ReportPayload["markets"][number],
    ],
    watchlistMarkdown: memory.watchlist ?? "",
    activePlans: memory.activePlans,
    lessonsMarkdown: memory.lessonsLearned,
  };

  const html = renderDailyReportHtml(payload);
  const savedPath = saveReportToDisk(memoryDir, html, wib.dateStr);
  return { html, savedPath };
}

async function startStdio(): Promise<void> {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function startHttp(): Promise<void> {
  const port = Number(process.env.MCP_PORT ?? process.env.PORT ?? 3005);
  const host = process.env.MCP_HOST ?? "127.0.0.1";
  const bearerToken = process.env.COPYTRADE_MCP_TOKEN?.trim() || "";

  if (!bearerToken) {
    throw new Error(
      "COPYTRADE_MCP_TOKEN is required when MCP_TRANSPORT=http. Refusing to start an unauthenticated HTTP MCP server.",
    );
  }

  const httpServer = http.createServer(async (req, res) => {
    const url = req.url?.split("?")[0] ?? "/";

    if (url === "/health" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          service: "copytrade-mcp",
          dryRun: isDryRun(),
          demoOnly: !isAllowRealAccounts(),
          paused: isTradingPaused(memoryDir),
        }),
      );
      return;
    }

    if (url === "/report" && req.method === "GET") {
      if (!verifyReportAuth(req, bearerToken)) {
        res.writeHead(401, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Unauthorized — provide ?token=<COPYTRADE_MCP_TOKEN> or Authorization: Bearer <token>");
        return;
      }
      try {
        const { html } = await buildLiveReportHtml();
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
      } catch (err) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(err instanceof Error ? err.message : "Failed to generate report");
      }
      return;
    }

    if (url !== "/mcp") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    if (!verifyBearerToken(req, bearerToken)) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    try {
      const server = createMcpServer();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : "Internal MCP server error",
          }),
        );
      }
    }
  });

  httpServer.listen(port, host, () => {
    console.log(`[copytrade-mcp] HTTP listening on http://${host}:${port}/mcp (dryRun=${isDryRun()})`);
  });
}

async function main(): Promise<void> {
  const mode = (process.env.MCP_TRANSPORT ?? "stdio").toLowerCase();
  if (mode === "http") {
    await startHttp();
    return;
  }
  await startStdio();
}

main().catch((err) => {
  console.error("[copytrade-mcp] Fatal:", err);
  process.exit(1);
});
