---
name: session-handover
description: Creates a concise, secret-free session handover document in .temp/HANDOVER-<topic>-YYYY-MM-DD_HHMM.md (WIB) when a chat grows long (~30-40 prompts), compacts repeatedly, or shifts to a new major topic.
---

# Session Handover Procedure

Use when a conversation gets long (**~30–40 prompts**), after multiple compactions, or when the user asks to continue in a new thread.

## Output Path
Write to: `.temp/HANDOVER-<kebab-topic>-YYYY-MM-DD_HHMM.md` (WIB / `Asia/Jakarta`). `.temp/` is gitignored — never commit scratch handovers to `main`.

## Required Sections (Keep ≤ 120 Lines)
1. **Current State Summary:** What is deployed, live, verified, and the latest `HEAD` commit hash.
2. **Completed This Session:** Short bullet list with relative paths and verified test/build results.
3. **Active Safety Locks & Infra Notes:** `DRY_RUN`, `ALLOW_REAL_ACCOUNTS`/`DEMO_ONLY`, cron status, VPS host, endpoint URLs (NO tokens/secrets!).
4. **Known Issues / Open Items:** Anything unverified, pending user action, or deferred.
5. **Recommended Next Steps:** Concrete ordered 1–3 actions for the next chat.
6. **Resume Prompt:** A 3–5 line copy-paste prompt the user can drop into the new chat.

## Rules
- Never include API keys, Bearer tokens, passwords, or private key contents.
- Use portable relative paths (no `file:///Users/...`).
- Check `git status -s` and `git log -n 5 --oneline` first so commit hashes and dirty files are exact.
