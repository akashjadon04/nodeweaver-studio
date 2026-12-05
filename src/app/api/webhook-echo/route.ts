import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const started = Date.now();
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = { note: "empty-json" };
  }
  return NextResponse.json({
    ok: true,
    receiver: "nodeweaver-webhook-echo",
    receivedAt: new Date().toISOString(),
    latencyMs: Math.max(1, Date.now() - started),
    engineHeader: req.headers.get("x-nodeweaver-engine") || "tri-engine",
    runIdHeader: req.headers.get("x-nodeweaver-run") || body.runId || "manual",
    echoed: body,
  });
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: "/api/webhook-echo",
    description: "Live HTTP POST webhook receiver used by n8n, Make.com, and Zapier action nodes inside NodeWeaver Studio.",
  });
}
