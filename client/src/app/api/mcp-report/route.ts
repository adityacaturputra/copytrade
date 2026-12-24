import { NextRequest, NextResponse } from "next/server";
import { verifyActionAuth } from "../_lib/action-auth";

export const dynamic = "force-dynamic";

const DEFAULT_MCP_URL = "https://129-226-82-76.sslip.io";

export async function GET(request: NextRequest) {
  const authError = verifyActionAuth(request);
  if (authError) return authError;

  const mcpUrl = (process.env.COPYTRADE_MCP_URL || DEFAULT_MCP_URL)
    .trim()
    .replace(/\/+$/, "");
  const mcpToken = process.env.COPYTRADE_MCP_TOKEN?.trim();

  if (!mcpToken) {
    return NextResponse.json(
      {
        success: false,
        error:
          "COPYTRADE_MCP_TOKEN is not configured on this server. Set it in Vercel Environment Variables (without NEXT_PUBLIC_).",
      },
      { status: 503 },
    );
  }

  try {
    const upstream = await fetch(`${mcpUrl}/report`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${mcpToken}`,
      },
      cache: "no-store",
    });

    const body = await upstream.text();

    if (!upstream.ok) {
      return NextResponse.json(
        {
          success: false,
          error:
            body.trim() ||
            `Failed to fetch MCP report (HTTP ${upstream.status}).`,
        },
        { status: upstream.status },
      );
    }

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to reach MCP server.";
    return NextResponse.json(
      {
        success: false,
        error: message,
      },
      { status: 502 },
    );
  }
}
