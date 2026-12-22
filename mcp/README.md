# copytrade-mcp

Deterministic, **zero-external-LLM-API-key** MCP server for `copytrade`.

> Reasoning is performed by the orchestrating agent (e.g., Antigravity). This server strictly provides data aggregation from `@copytrade/shared` (MongoDB `RiskSettings`, Discord/Telegram signals, `DraftTrade`, `Position`), local `.md` memory operations, and hardcoded risk guardrails.

## Tools

| Tool | Type | Purpose |
| :--- | :--- | :--- |
| `get_hourly_briefing` | Read | Aggregates `memory/*.md`, kill switch status, effective `RiskSettings` (`global → account → source_chat`), `PortfolioContext`, open/recent closed positions, Discord/Telegram signals, pending drafts, and recent logs |
| `get_position_detail` | Read | Live DB detail for one position + matching `memory/plans/<position_id>.md` |
| `upsert_position_plan` | Memory | Creates/updates `memory/plans/<position_id>.md` (enforces `Counter-Thesis`) |
| `archive_closed_trade` | Memory | Moves closed plan into `memory/journal/YYYY-MM/<YYYY-MM-DD>-<position_id>.md` |
| `append_lesson_learned` | Memory | Appends 1 concise row to `memory/lessons-learned.md` (warns if > 20 active rules) |
| `check_guardrail_sl_update` | Guardrail | Rejects widening Stop Loss away from entry |
| `check_guardrail_open_order` | Guardrail | Rejects missing SL, `PAUSE`, `openPositions >= maxPositions`, or risk > cap |

## Transports

1. **`stdio` (Local Desktop App):**
   ```bash
   pnpm --filter @copytrade/mcp start
   ```
2. **`http` (VPS / Remote Automation, Streamable HTTP + Bearer Auth):**
   ```bash
   MCP_TRANSPORT=http MCP_HOST=127.0.0.1 MCP_PORT=3005 COPYTRADE_MCP_TOKEN=<strong-random-token> pnpm --filter @copytrade/mcp start:http
   ```
   - Refuses to start without `COPYTRADE_MCP_TOKEN`.
   - Exposes `GET /health` and `POST /mcp` (behind `Authorization: Bearer <token>`).
   - Place behind an HTTPS reverse proxy (Caddy / Nginx / Cloudflare Tunnel) on your VPS.

## Environment Variables (No Secrets in Git)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `MONGODB_URI` | *(optional)* | Connects live `RiskSettings`, Discord/Telegram signals, drafts, and positions (gracefully returns memory-only briefing if unset) |
| `COPYTRADE_MEMORY_DIR` | `../memory` | Path to `memory/` directory |
| `MCP_TRANSPORT` | `stdio` | `stdio` or `http` |
| `MCP_HOST` | `127.0.0.1` | Bind host for HTTP mode |
| `MCP_PORT` | `3005` | Bind port for HTTP mode |
| `COPYTRADE_MCP_TOKEN` | *(required in HTTP mode)* | Scoped Bearer token for authenticating MCP clients |
| `DRY_RUN` | `true` | Must be explicitly set to `false` for live order execution |
| `TRADING_PAUSED` | `false` | Set `true` (or create `memory/PAUSE`) to halt all mutations |

## Build & Verify

```bash
pnpm install
pnpm --filter @copytrade/shared build
pnpm --filter @copytrade/mcp build
pnpm vitest run mcp/src/guardrails.test.ts
```
