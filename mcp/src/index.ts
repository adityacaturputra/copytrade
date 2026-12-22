import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { isDryRun, isTradingPaused, validateOpenOrder, validateSlNotWidened } from "./guardrails.js";
import {
  appendLessonLearned,
  archiveClosedTrade,
  readMemorySnapshot,
  resolveMemoryDir,
  upsertPositionPlan,
} from "./memory.js";

const memoryDir = resolveMemoryDir();
const backendBaseUrl = (process.env.COPYTRADE_BACKEND_URL ?? "http://localhost:3001").replace(/\/$/, "");

async function fetchBackendJson(pathname: string): Promise<unknown> {
  const res = await fetch(`${backendBaseUrl}${pathname}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Backend ${pathname} returned HTTP ${res.status}`);
  }
  return res.json();
}

const server = new McpServer({
  name: "copytrade-mcp",
  version: "0.1.0",
});

server.tool(
  "get_hourly_briefing",
  "Coarse-grained briefing combining memory/*.md, kill switch status, and (when backend is reachable) drafts/logs/risk settings.",
  {
    includeBackend: z.boolean().optional().default(true),
  },
  async ({ includeBackend }) => {
    const memory = readMemorySnapshot(memoryDir);
    const paused = isTradingPaused(memoryDir);

    let backend: Record<string, unknown> | null = null;
    if (includeBackend) {
      try {
        const [drafts, logs] = await Promise.all([
          fetchBackendJson("/api/drafts?status=pending"),
          fetchBackendJson("/api/logs?limit=15"),
        ]);
        backend = { drafts, logs };
      } catch (err) {
        backend = {
          reachable: false,
          note: err instanceof Error ? err.message : String(err),
        };
      }
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              paused,
              dryRun: isDryRun(),
              memory,
              backend,
              todoWireDirectShared: [
                "RiskConfig (global → account → source_chat) via shared/src/lib/risk/index.ts",
                "DiscordSourceProvider.fetchMessages via shared/src/lib/source/discord/index.ts",
                "PortfolioContext & open positions via shared/src/lib/exchange/ExchangeFactory.ts",
              ],
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  "upsert_position_plan",
  "Create or update memory/plans/<position_id>.md (enforces Counter-Thesis requirement).",
  {
    positionId: z.string().min(1),
    content: z.string().min(1),
  },
  async ({ positionId, content }) => {
    if (isTradingPaused(memoryDir)) {
      return { content: [{ type: "text", text: "PAUSED" }] };
    }
    const result = upsertPositionPlan(memoryDir, positionId, content);
    return { content: [{ type: "text", text: JSON.stringify({ success: true, ...result }) }] };
  },
);

server.tool(
  "archive_closed_trade",
  "Archive a closed plan into memory/journal/YYYY-MM/<YYYY-MM-DD>-<position_id>.md.",
  {
    positionId: z.string().min(1),
    closedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    evaluationMarkdown: z.string().min(1),
  },
  async ({ positionId, closedDate, evaluationMarkdown }) => {
    const result = archiveClosedTrade({ memoryDir, positionId, closedDate, evaluationMarkdown });
    return { content: [{ type: "text", text: JSON.stringify({ success: true, ...result }) }] };
  },
);

server.tool(
  "append_lesson_learned",
  "Append one concise rule row to memory/lessons-learned.md.",
  {
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    tag: z.string().min(1),
    rootCause: z.string().min(1),
    rule: z.string().min(1),
  },
  async ({ date, tag, rootCause, rule }) => {
    const result = appendLessonLearned({ memoryDir, date, tag, rootCause, rule });
    return { content: [{ type: "text", text: JSON.stringify({ success: true, ...result }) }] };
  },
);

server.tool(
  "check_guardrail_sl_update",
  "Deterministic validation before tightening/updating Stop Loss (refuses widening SL away from entry).",
  {
    side: z.enum(["LONG", "SHORT"]),
    entryPrice: z.number().positive(),
    currentSl: z.number().positive().nullable(),
    newSl: z.number().positive(),
  },
  async (params) => {
    const result = validateSlNotWidened(params);
    return { content: [{ type: "text", text: JSON.stringify({ dryRun: isDryRun(), ...result }) }] };
  },
);

server.tool(
  "check_guardrail_open_order",
  "Deterministic validation before opening a new trade (requires SL, checks maxPositions & maxRiskPerTradePercent).",
  {
    stopLoss: z.number().positive().nullable().optional(),
    openPositionsCount: z.number().int().min(0),
    maxPositions: z.number().int().min(0),
    estimatedRiskPercent: z.number().min(0),
    maxRiskPerTradePercent: z.number().positive(),
  },
  async (params) => {
    const result = validateOpenOrder({ memoryDir, ...params });
    return { content: [{ type: "text", text: JSON.stringify({ dryRun: isDryRun(), ...result }) }] };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
