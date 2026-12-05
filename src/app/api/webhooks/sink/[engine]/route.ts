import { NextRequest, NextResponse } from "next/server";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ engine: string }> }
) {
  const { engine } = await context.params;
  const payload = await req.json().catch(() => ({}));
  return NextResponse.json({
    ok: true,
    receivedBy: `nodeweaver-${engine}-webhook-sink`,
    receivedAt: new Date().toISOString(),
    eventId: (payload as Record<string, unknown>).eventId || "unknown",
    action: (payload as Record<string, unknown>).recommendedAction || "dispatched",
  });
}
