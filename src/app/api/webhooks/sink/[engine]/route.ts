import { NextRequest, NextResponse } from "next/server";
import { sha256Hex } from "@/lib/hmac";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ engine: string }> }
) {
  const { engine } = await context.params;
  const rawBody = await req.text().catch(() => "{}");
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    payload = { rawBody };
  }
  const receivedAt = new Date().toISOString();
  const payloadSha256 = sha256Hex(rawBody);

  return NextResponse.json(
    {
      ok: true,
      receivedBy: `nodeweaver-${engine}-webhook-sink`,
      engine,
      receivedAt,
      payloadSha256,
      eventId: payload.eventId || payload.runId || "live",
      stage: payload.stage || "delivery",
      echoedKeys: Object.keys(payload),
    },
    {
      headers: {
        "x-nodeweaver-sink-sha256": payloadSha256,
        "x-nodeweaver-engine": engine,
      },
    }
  );
}
