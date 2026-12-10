import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, type AuthenticatedUser } from "@/lib/auth";
import { handleMcpJsonRpc } from "@/lib/mcp/server";
import { isOfflineTestMode } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };

    let sessionUser: AuthenticatedUser | null = null;
    if (!isOfflineTestMode() && body.method === "tools/call") {
      sessionUser = await getSessionUser(req);
      if (!sessionUser) {
        return NextResponse.json(
          {
            jsonrpc: "2.0",
            id: body.id ?? null,
            error: { code: -32001, message: "Authentication required for NodeWeaver MCP tools/call." },
          },
          { status: 401 }
        );
      }
    } else if (!isOfflineTestMode()) {
      sessionUser = await getSessionUser(req);
    }

    const scopeHeader = req.headers.get("x-mcp-scopes");
    const scopes = scopeHeader
      ? scopeHeader.split(",").map((s) => s.trim()).filter(Boolean)
      : ["read:runs", "dispatch:automation", "read:audit"];

    const result = await handleMcpJsonRpc(body, scopes, sessionUser ?? undefined);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32700,
          message: err instanceof Error ? err.message : "Invalid JSON-RPC request",
        },
      },
      { status: 400 }
    );
  }
}

export async function GET() {
  const result = await handleMcpJsonRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  return NextResponse.json(result);
}
