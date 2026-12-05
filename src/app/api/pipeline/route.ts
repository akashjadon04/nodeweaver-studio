import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SAMPLE_SCENARIOS } from "@/lib/scenarios";
import {
  decideHitlRun,
  ensureSeededState,
  executePipelineRun,
  getStateSnapshot,
  replayDlqItem,
  toggleKillSwitch,
} from "@/lib/store";
import type { IncomingEventPayload } from "@/lib/types";

const RunRequestSchema = z.object({
  scenarioIndex: z.number().int().min(0).max(SAMPLE_SCENARIOS.length - 1).optional(),
  event: z
    .object({
      id: z.string().min(1),
      scenarioId: z.enum([
        "shopify-refund-guard",
        "typeform-lead-enrichment",
        "stripe-dunning-recovery",
        "zendesk-injection-defense",
        "vip-churn-escalation",
      ]),
      source: z.string().min(1),
      customerEmail: z.string().email(),
      customerName: z.string().min(1),
      company: z.string().optional(),
      orderId: z.string().optional(),
      amountUsd: z.number().min(0),
      subject: z.string().min(1),
      body: z.string().min(1),
      simulateDownstreamFailure: z.boolean().optional(),
      targetPlatforms: z.array(z.enum(["n8n", "make", "zapier"])).min(1),
    })
    .optional(),
  allowRemoteLlm: z.boolean().optional(),
});

export async function GET() {
  await ensureSeededState();
  const snap = getStateSnapshot();
  return NextResponse.json({
    scenarios: SAMPLE_SCENARIOS,
    runs: snap.runs,
    dlq: snap.dlq,
    auditLog: snap.auditLog,
    spendUsedUsd: snap.spendUsedUsd,
    dailySpendCapUsd: snap.dailySpendCapUsd,
    paused: snap.paused,
  });
}

export async function POST(req: NextRequest) {
  await ensureSeededState();
  const state = getStateSnapshot();

  const body = (await req.json()) as Record<string, unknown>;
  if (body.action === "kill_switch") {
    const paused = toggleKillSwitch(Boolean(body.paused));
    return NextResponse.json({ ok: true, paused });
  }
  if (body.action === "hitl_decide") {
    const runId = String(body.runId || "");
    const decision = body.decision === "reject" ? "reject" : "approve";
    const baseUrl = req.nextUrl.origin;
    const updated = await decideHitlRun(runId, decision, "Akash Jadon", baseUrl);
    if (!updated) {
      return NextResponse.json({ error: "Run not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, run: updated });
  }
  if (body.action === "dlq_replay") {
    const dlqId = String(body.dlqId || "");
    const replayed = await replayDlqItem(dlqId, req.nextUrl.origin);
    if (!replayed) {
      return NextResponse.json({ error: "DLQ entry not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, dlq: replayed });
  }

  if (state.paused) {
    return NextResponse.json(
      { error: "Operator Kill Switch is active. Resume pipelines before dispatching." },
      { status: 423 }
    );
  }

  const parsed = RunRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid pipeline payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const event: IncomingEventPayload =
    parsed.data.event ||
    SAMPLE_SCENARIOS[parsed.data.scenarioIndex ?? 0];

  const run = await executePipelineRun(event, {
    allowRemoteLlm: parsed.data.allowRemoteLlm ?? true,
    baseUrl: req.nextUrl.origin,
  });

  return NextResponse.json({ ok: true, run });
}
