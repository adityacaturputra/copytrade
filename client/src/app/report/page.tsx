"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getActionAuthHeaders } from "@/lib/action-auth";
import { useActionAuth } from "@/lib/action-auth-context";

type ReportState =
  | { status: "loading" }
  | { status: "locked" }
  | { status: "error"; message: string }
  | { status: "ready"; html: string; updatedAt: string };

export default function ReportPage() {
  const { unlock, isVerifying, error: authError } = useActionAuth();
  const [state, setState] = useState<ReportState>({ status: "loading" });
  const [password, setPassword] = useState("");

  const loadReport = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/mcp-report", {
        method: "GET",
        headers: getActionAuthHeaders(),
        cache: "no-store",
      });

      if (res.status === 403) {
        setState({ status: "locked" });
        return;
      }

      if (!res.ok) {
        let message = `Failed to load report (HTTP ${res.status}).`;
        try {
          const data = (await res.json()) as { error?: string };
          if (data?.error) message = data.error;
        } catch {
          // Ignore JSON parse errors for non-JSON responses
        }
        setState({ status: "error", message });
        return;
      }

      const html = await res.text();
      setState({
        status: "ready",
        html,
        updatedAt: new Date().toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      });
    } catch (err) {
      setState({
        status: "error",
        message:
          err instanceof Error ? err.message : "Failed to load MCP report.",
      });
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleUnlock = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password.trim()) return;
    const ok = await unlock(password);
    if (ok) {
      setPassword("");
      await loadReport();
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-dark-100 font-sans text-slate-200 antialiased">
      <header className="border-b border-slate-800 bg-dark-100/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <div>
            <h1 className="text-lg font-semibold text-white">MCP Report</h1>
            <p className="text-xs text-slate-400">
              Live briefing proxied securely via server-side API
              {state.status === "ready" ? ` · Updated ${state.updatedAt}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void loadReport()}
              disabled={state.status === "loading"}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
            >
              {state.status === "loading" ? "Loading…" : "🔄 Refresh"}
            </button>
            <Link
              href="/"
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 transition hover:bg-slate-700"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        {state.status === "loading" ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
            <div className="flex items-center gap-3">
              <div className="spinner h-4 w-4 border-2" />
              <span>Loading MCP report…</span>
            </div>
          </div>
        ) : null}

        {state.status === "locked" ? (
          <div className="flex flex-1 items-center justify-center p-4">
            <form
              onSubmit={(event) => void handleUnlock(event)}
              className="w-full max-w-sm space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-xl"
            >
              <div>
                <h2 className="text-base font-semibold text-white">
                  🔒 Action Password Required
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Unlock with your dashboard action password to view the live
                  MCP report.
                </p>
              </div>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter action password"
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:border-primary-500"
                autoFocus
              />
              {authError ? (
                <p className="text-xs text-red-400">{authError}</p>
              ) : null}
              <button
                type="submit"
                disabled={isVerifying || !password.trim()}
                className="w-full rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-primary-500 disabled:opacity-50"
              >
                {isVerifying ? "Verifying…" : "Unlock Report"}
              </button>
            </form>
          </div>
        ) : null}

        {state.status === "error" ? (
          <div className="flex flex-1 items-center justify-center p-4">
            <div className="w-full max-w-md space-y-3 rounded-xl border border-rose-900/50 bg-rose-950/20 p-6 text-sm text-rose-200">
              <div className="font-semibold">Unable to load MCP report</div>
              <p className="text-xs text-rose-300/90">{state.message}</p>
              <button
                onClick={() => void loadReport()}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-700"
              >
                Try Again
              </button>
            </div>
          </div>
        ) : null}

        {state.status === "ready" ? (
          <iframe
            title="CopyTrade MCP Report"
            srcDoc={state.html}
            sandbox="allow-scripts"
            className="h-full w-full flex-1 border-0 bg-[#0b1020]"
          />
        ) : null}
      </main>
    </div>
  );
}
