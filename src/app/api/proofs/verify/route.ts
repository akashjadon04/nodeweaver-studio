import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyNodeExecutionProof } from "@/lib/hmac";

const VerifySchema = z.object({
  proof: z.object({
    proofId: z.string(),
    timestampIso: z.string(),
    runtimeEngine: z.enum(["http-fetch", "node:vm", "hmac-policy", "shield-scanner"]),
    endpointOrRuntime: z.string(),
    httpStatus: z.number().optional(),
    measuredLatencyMs: z.number(),
    vmExpressionExecuted: z.string().optional(),
    requestSha256: z.string(),
    responseSha256: z.string(),
    hmacDigest: z.string(),
    reproduceCurl: z.string().optional(),
  }),
  requestPayload: z.unknown().optional(),
  responsePayload: z.unknown().optional(),
});

export async function POST(req: NextRequest) {
  const json = await req.json().catch(() => null);
  const parsed = VerifySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ valid: false, error: "Invalid proof payload" }, { status: 400 });
  }
  const result = verifyNodeExecutionProof(
    parsed.data.proof,
    parsed.data.requestPayload,
    parsed.data.responsePayload
  );
  return NextResponse.json({
    ok: true,
    verifiedAt: new Date().toISOString(),
    ...result,
  });
}
