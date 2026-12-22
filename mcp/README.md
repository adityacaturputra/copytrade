# copytrade-mcp

Deterministic, **zero-external-LLM-API-key** MCP server for `copytrade`.

> Reasoning is performed by the orchestrating agent (e.g., Antigravity). This server strictly provides data aggregation, local `.md` memory operations, hardcoded risk guardrails, and gated execution.

## Architecture

- **Read Tools (Coarse-Grained):**
  - `get_hourly_briefing` — Aggregates effective `RiskConfig` (MongoDB `global → account → source_chat`), `PortfolioContext`, open/recent closed positions, Discord/Telegram signals & `pending` drafts, and `memory/*.md`.
  - `get_position_detail` — Live position detail + matching `memory/plans/<position_id>.md`.
- **Memory Tools (Local `.md`):**
  - `upsert_position_plan` — Creates/updates `memory/plans/<position_id>.md` (requires non-empty `counter_thesis`).
  - `archive_closed_trade` — Moves closed plan into `memory/journal/YYYY-MM/<YYYY-MM-DD>-<position_id>.md` with `R-multiple` and rule adherence.
  - `append_lesson_learned` — Appends 1 concise row to `memory/lessons-learned.md` (enforces ≤ 20 active rule cap check).
- **Guardrails (`src/guardrails.ts`):**
  - Kill switch: aborts all write/mutating actions if `TRADING_PAUSED=true` or `memory/PAUSE` exists.
  - `DRY_RUN=true` default (returns simulated payload instead of executing live).
  - Rejects `place_order` without a valid Stop Loss.
  - Rejects `update_sl_tp` that widens Stop Loss away from entry.
  - Rejects opening when `openPositions >= maxPositions` or estimated loss exceeds `maxRiskPerTradePercent`.

## Environment Variables (No Secrets in Git)

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `COPYTRADE_MEMORY_DIR` | No | `../memory` | Path to `memory/` directory |
| `COPYTRADE_BACKEND_URL` | No | `http://localhost:3001` | Existing Express backend URL for Discord/Risk/Exchange calls |
| `COPYTRADE_ACTION_PASSWORD` | For live mutating calls | *(empty)* | Forwarded as `x-action-password` header to backend (`server/src/lib/action-auth.ts`) |
| `COPYTRADE_MCP_TOKEN` | For remote HTTP mode | *(empty)* | Scoped bearer token for authenticating MCP clients |
| `DRY_RUN` | No | `true` | Must be explicitly set to `false` for live order execution |
| `TRADING_PAUSED` | No | `false` | Set `true` (or create `memory/PAUSE`) to halt all mutations |

## Setup (Phase 2)

```bash
cd mcp
pnpm install @modelcontextprotocol/sdk zod
pnpm build
```

Then register in your client using `.mcp/servers.example.json` as reference (keep real tokens in env vars only).
