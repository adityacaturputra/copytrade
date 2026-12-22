# AGENTS.md

Vendor-neutral entrypoint for AI agents working on `copytrade`.

> Legacy coding/repo rules live in [`.ai/RULES.md`](.ai/RULES.md). Consult it when modifying application code in `shared/`, `server/`, or `client/`.

## Architecture Map

| Path | Purpose | Mutability |
| :--- | :--- | :--- |
| `.agents/skills/` | On-demand procedures (`SKILL.md`, progressive disclosure) | Static (human-edited) |
| `.mcp/` | MCP server declarations & env placeholders (no secrets) | Static (config) |
| `memory/` | Persistent trading state, plans, lessons, and closed trade journal | Dynamic (updated on real events) |
| `sprints/` | Planning and design docs | Reference |
| `shared/`, `server/`, `client/` | Monorepo application code | **Do NOT touch during automated trading reviews** |

## Core Principles

1. **Zero External LLM API Key:** Reasoning is performed by the orchestrating agent (e.g., Antigravity). MCP servers in this repo are strictly deterministic (data, `.md` memory, risk guardrails, execution).
2. **Kill Switch First:** If `memory/PAUSE` exists, immediately abort and output `PAUSED`.
3. **NO-OP Discipline:** If there are no new positions, no closed trades, and no material plan revisions, do **not** edit files or create commits — output a single line: `NO-OP`.
4. **Hard Constraints (Non-Negotiable):**
   - Never write API keys, passwords, tokens, or webhook URLs into `.md` files, prompts, or commits.
   - Never remove or widen an existing Stop Loss away from entry.
   - Every active position plan in `memory/plans/<position_id>.md` must include a 1-line `Counter-Thesis`.
   - Keep `memory/lessons-learned.md` concise (≤ 20 active rules).

## Active Skills

- `.agents/skills/hourly-review/SKILL.md` — Scheduled hourly check (Dry-Run / Tahap A default).
- `.agents/skills/close-trade-eval/SKILL.md` — Archive closed trades, record `R-multiple`, and append lessons.
