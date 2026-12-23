---
name: coding-standards
description: Coding, TypeScript, testing, MCP safety, and deployment standards for the copytrade monorepo (shared/, server/, client/, mcp/). Read before modifying application or MCP code.
---

# CopyTrade Coding Standards

Always consult [`.ai/RULES.md`](../../../.ai/RULES.md) alongside this skill when modifying `shared/`, `server/`, or `client/`.

## Core Engineering Rules
1. **Minimal, Focused Diffs:** Do not touch unrelated files or refactor working code outside task scope.
2. **Reuse `@copytrade/shared`:** Keep risk math (`calculateRisk`, `resolveEffectiveRiskConfig`), exchange clients (`ExchangeFactory`), and DB models in `shared/` — never duplicate logic in `mcp/` or `server/`.
3. **Strict TypeScript & Clean Builds:** Run package build + tests after every code edit:
   - `pnpm --filter @copytrade/shared build` (if `shared/` changed)
   - `pnpm --filter @copytrade/mcp build` (if `mcp/` changed)
   - `pnpm vitest run mcp/src/guardrails.test.ts` (or relevant test suite)
4. **Zero Secret Leaks:** Never log tokens, API keys, refresh tokens, `exchangeData`, `sourceData`, or `.env` values. Always include MongoDB projections `{ sourceData: 0, exchangeData: 0, token: 0, credentials: 0 }` before inspecting or returning `Account` records.
5. **No Auto-Commit / No Auto-Push:** Leave code edits unstaged/uncommitted unless the user explicitly asks to commit or push.

## Known Technical Gotchas (Compound Engineering)
- **MCP SDK + Zod v3.25 `tsc` OOM:** `@modelcontextprotocol/sdk@1.29` + `zod@3.25` causes infinite type recursion/heap OOM in `McpServer.tool()`. Keep `mcp/src/index.ts` on low-level `Server` + plain JSON Schema (no `zod` dependency).
- **Bybit Demo / Proxy Bursts:** Avoid `Promise.all` bursts against Bybit via outbound proxy — fetch sequentially (`loadAccountBalance`, `loadMarketSnapshot`) and retry once if `totalBalance === 0`.
- **Bybit Public vs Demo Price & Timestamps:** Use `api.bybit.com/v5/market/*` sequentially for real market klines/macro (0 proxy quota). Always normalize timestamps (`ts < 1e12 ? ts * 1000 : ts`) before formatting WIB (`Asia/Jakarta`).
- **Bybit `placeOrder` MARKET SL:** Some adapters do not attach `stopLossPrice` inline on MARKET entry. `executePlaceOrder` explicitly calls `placeStopLoss` (and `placeTakeProfit`) right after MARKET fill.
- **Bybit Isolated Margin Wallet:** `totalAvailableBalance` often returns `""` (parsed as `0`). Use `availableBalance > 0 ? availableBalance : totalBalance` for position sizing.
- **Cron vs Manual Mode:** `Manual Mode` does NOT disable cron jobs (`scheduler.ts` checks `job.enabled` only). Keep `Position Monitor`, `TP/SL Monitor`, and `Orphan Cleanup` disabled when Antigravity owns position management.
- **Remote Cloud Automations:** Custom local `mcp_config.json` does not sync to Remote sandboxes. Use Antigravity Remote **Network Secrets** (`COPYTRADE_MCP_TOKEN` scoped to `129-226-82-76.sslip.io`) and the single-call `curl` snippet in `hourly-review/SKILL.md`.
