# AI Agent Guardrails & Workspace Rules (`AGENTS.md`)

Vendor-neutral always-on rules for all AI agents working on `copytrade`. Core priorities: **zero secret leaks, zero external LLM API keys, deterministic risk guardrails, progressive disclosure via skills, session hygiene, and Auto Compound Engineering.**

> Legacy coding/repo rules live in [`.ai/RULES.md`](.ai/RULES.md). Consult it alongside [`coding-standards`](.agents/skills/coding-standards/SKILL.md) when modifying `shared/`, `server/`, `client/`, or `mcp/`.

## 1. Security, Secrets & Link Portability
- **Zero-Read Secrets:** Never read, print, or commit values from `.env*`, `../personal-vault/secrets/`, `*.secret`, `*.key`, or `*.pem`. Mask any accidental secret as `[REDACTED_SECRET]`.
- **Vault Wrapper:** When cross-project CLI/API auth is needed, invoke `python3 ../personal-vault/tools/vault-exec.py ...` (strictly in-memory + auto-redaction).
- **Zero External LLM API Key:** Reasoning is performed by the orchestrating agent (e.g., Antigravity). `mcp/` is strictly deterministic (data, `.md` memory, indicators, risk math, guardrails, execution).
- **Portable Relative Links:** Never write `file:///Users/...` inside repo `.md` files — use relative paths only.

## 2. Hard Trading & Safety Constraints (Non-Negotiable)
- **Kill Switch First:** If `memory/PAUSE` exists (or `TRADING_PAUSED=true`), immediately abort mutations and output `PAUSED`.
- **DEMO_ONLY Lock:** `ALLOW_REAL_ACCOUNTS=false` by default — real accounts are hard-rejected by `copytrade-mcp`.
- **Stop Loss Discipline:** Never open a trade without a physical Stop Loss; never remove or widen an existing Stop Loss away from entry.
- **NO-OP & Anti-Bloat:** No real event = no file edits / no commits (emit 2-line telemetry `NO-OP` + `NEXT:`). Keep `memory/lessons-learned.md` ≤ 20 active rules and `memory/watchlist.md` ≤ 3 active candidates with TTL.
- **Every Active Plan:** Must include a 1-line `Counter-Thesis` in `memory/plans/<position_id>.md`.
- **Git Policy:** Never auto-commit or auto-push application code (`shared/`, `server/`, `client/`, `mcp/`) unless explicitly asked by the user.

## 3. Architecture Map

| Path | Purpose | Mutability |
| :--- | :--- | :--- |
| `.agents/skills/` | On-demand procedures (`SKILL.md`, progressive disclosure) | Static (human/compound-updated) |
| `.mcp/` | MCP server declarations & env placeholders (no secrets) | Static |
| `mcp/` | Deterministic MCP server (`17` tools, `stdio` + HTTP Bearer, `/report`) | App code |
| `memory/` | Live trading state (`trading-style`, `watchlist`, `plans/`, `journal/`, `lessons-learned`) | Dynamic (on real events) |
| `reports/` | Generated dark-mode HTML reports (gitignored) | Generated |
| `.temp/` | Scratch files & session handover docs (gitignored) | Temporary |
| `shared/`, `server/`, `client/` | Monorepo application code | **Do NOT touch during automated trading reviews** |

## 4. Skill Routing (*Progressive Disclosure*)

| Task Type | Read `SKILL.md` | References |
| :--- | :--- | :--- |
| **Scheduled hourly review, live scan, Demo execution** | [`hourly-review`](.agents/skills/hourly-review/SKILL.md) | [`memory/trading-style.md`](memory/trading-style.md), [`memory/watchlist.md`](memory/watchlist.md) |
| **Closed trade archive, `R-multiple`, compound lesson** | [`close-trade-eval`](.agents/skills/close-trade-eval/SKILL.md) | [`memory/lessons-learned.md`](memory/lessons-learned.md) |
| **Coding, refactor, bugfix, MCP changes, tests** | [`coding-standards`](.agents/skills/coding-standards/SKILL.md) | [`.ai/RULES.md`](.ai/RULES.md) |
| **Long session wrap-up / context handover** | [`session-handover`](.agents/skills/session-handover/SKILL.md) | `.temp/HANDOVER-*.md` |

## 5. Session Hygiene, `.temp/` & Auto Compound Engineering
- **Anti-Mega-Session & Handoff:** When a session grows long (**~30–40 prompts**, multiple compactions, or switching major topics), **warn the user to start a New Chat** and write a handover doc to `.temp/HANDOVER-<topik>-YYYY-MM-DD_HHMM.md` (WIB) using [`session-handover`](.agents/skills/session-handover/SKILL.md).
- **Context Efficiency:** Batch independent tool calls in parallel; delegate broad codebase surveys to the `research` subagent; keep outputs concise.
- **Auto Compound Engineering:** Whenever a user correction, repeated mistake, or technical gotcha occurs (e.g., Bybit seconds-vs-ms timestamps, proxy parallel burst limits, Zod v3.25 TS OOM), **immediately record a concise 1–2 line rule** in the relevant `.agents/skills/<skill>/SKILL.md` and report what was updated.
- **Exhaustive Troubleshooting (Never Give Up Early):** If an operation fails (e.g., Remote VM `git push` `HTTP 403` / `send-pack` disconnect), **do not stop at the first failure** — systematically brainstorm and try every safe, sanctioned fallback in order (for GitHub sync: `git -c http.version=HTTP/1.1 push` → `gh api` Contents API `PUT`/`DELETE` → `gh api` Git Data API atomic commit; see [`hourly-review`](.agents/skills/hourly-review/SKILL.md) Step 6). Record every verified fix in the relevant `.md` file; never leak/ask for raw PATs or bypass access controls.

## 6. VPS & Live MCP Reference (Non-Secret)
- **SSH (from Mac):** `ubuntu@129.226.82.76` (Tencent Cloud Lighthouse Singapore, key `~/.ssh/id_ed25519` via macOS Keychain). Cross-project map: `../personal-vault/notes/tencent-vps.md`.
- **PM2 Services:** `copytrade-backend` (`:3001`, cron `Signal Check` ON, `Position Monitor` / `TP/SL Monitor` / `Orphan Cleanup` OFF) and `copytrade-mcp` (`127.0.0.1:3005`, `DRY_RUN=false`, `ALLOW_REAL_ACCOUNTS=false` / `DEMO_ONLY` lock active).
- **HTTPS Endpoints (Nginx + Certbot):** `https://129-226-82-76.sslip.io/mcp` (health: `/mcp/health`, report: `/report`).
- **Token Location (Zero-Read):** `~/copytrade/mcp/.env` (VPS) & `../personal-vault/secrets/copytrade-mcp-token.secret` (Mac, gitignored).
- **Bybit Note:** Singapore is listed as an Excluded Jurisdiction in Bybit ToS — do not rely on `129.226.82.76` directly for Bybit Real trading keys.

## 7. Pre-Output Checklist
- [ ] Zero secrets/tokens/credentials leaked, and no `file:///Users/...` links in repo `.md` files?
- [ ] App code changes left uncommitted unless explicitly requested?
- [ ] Tests/build run and verified for any code changes?
- [ ] New gotchas compound-engineered into the relevant skill, and long sessions flagged for handover?
