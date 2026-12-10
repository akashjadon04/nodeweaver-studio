import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, type AuthenticatedUser } from "@/lib/auth";
import { PROBLEM_SCENARIOS } from "@/lib/scenarios";
import {
  decideHitlRun,
  ensureSeededState,
  executePipelineRun,
  getStateSnapshot,
  healAndReplayDlq,
  isOfflineTestMode,
} from "@/lib/store";
import type { IncomingEventPayload, PipelineRunRecord } from "@/lib/types";

const FaultsSchema = z.object({
  simulateRateLimit429: z.boolean().default(false),
  injectBrokenSchema: z.boolean().default(false),
  forceHitlPause: z.boolean().default(false),
  autoSelfHeal: z.boolean().default(true),
  externalWebhookUrl: z.string().optional(),
});

const RunRequestSchema = z.object({
  scenarioIndex: z.number().int().min(0).max(PROBLEM_SCENARIOS.length - 1).optional(),
  faultOverrides: FaultsSchema.partial().optional(),
  customPrompt: z.string().optional(),
  customAmountUsd: z.number().min(0).optional(),
  byokApiKey: z.string().optional(),
  event: z
    .object({
      id: z.string().min(1),
      scenarioId: z.enum([
        "vip-order-intake",
        "flash-sale-429-oversell",
        "duplicate-stripe-fx-hitl",
        "schema-crash-self-heal",
        "prompt-injection-guard",
        "custom-prompt",
      ]),
      title: z.string().min(1),
      problemStatement: z.string().min(1),
      source: z.string().min(1),
      customerEmail: z.string().email(),
      customerName: z.string().min(1),
      company: z.string().optional(),
      orderId: z.string().optional(),
      amountUsd: z.number().min(0),
      subject: z.string().min(1),
      body: z.string().min(1),
      customPrompt: z.string().optional(),
      rawWebhookJson: z.record(z.unknown()).optional(),
      faults: FaultsSchema,
      targetPlatforms: z.array(z.enum(["n8n", "make", "zapier"])).min(1),
    })
    .optional(),
});

function cleanWordSlice(text: string, maxLen: number): string {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLen) return normalized;
  const sliced = normalized.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace > 20 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function buildCustomEvent(prompt: string, amountUsd: number, faults: z.infer<typeof FaultsSchema>): IncomingEventPayload {
  const cleanTitle = cleanWordSlice(prompt, 72);
  return {
    id: `custom_${Date.now().toString(36)}`,
    scenarioId: "custom-prompt",
    title: cleanTitle,
    problemStatement: prompt,
    source: "custom.agent/webhook",
    customerEmail: "ops@northstar-retail.com",
    customerName: "Akash Operator",
    company: "Custom Automation Blueprint",
    orderId: `NW-${Math.floor(10000 + Math.random() * 89999)}`,
    amountUsd,
    subject: cleanWordSlice(prompt, 84),
    body: `${prompt} (Policy threshold check: $${amountUsd.toFixed(2)}).`,
    customPrompt: prompt,
    rawWebhookJson: {
      prompt,
      amountUsd,
      customer: faults.injectBrokenSchema
        ? { name: "Akash Operator", email: "ops@northstar-retail.com" }
        : { name: "Akash Operator", email: "ops@northstar-retail.com", phone: "+1-415-555-0192" },
    },
    faults,
    targetPlatforms: ["n8n", "make", "zapier"],
  };
}

export async function GET(req: NextRequest) {
  let sessionUser: AuthenticatedUser | null = null;
  if (!isOfflineTestMode()) {
    sessionUser = await getSessionUser(req);
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  await ensureSeededState(req.nextUrl.origin, sessionUser ?? undefined);
  const snap = await getStateSnapshot(sessionUser?.id);
  return NextResponse.json({
    user: sessionUser,
    scenarios: PROBLEM_SCENARIOS,
    runs: snap.runs,
    dlq: snap.dlq,
    auditLog: snap.auditLog,
    spendUsedUsd: snap.spendUsedUsd,
    dailySpendCapUsd: snap.dailySpendCapUsd,
  });
}

export async function POST(req: NextRequest) {
  let sessionUser: AuthenticatedUser | null = null;
  if (!isOfflineTestMode()) {
    sessionUser = await getSessionUser(req);
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  await ensureSeededState(req.nextUrl.origin, sessionUser ?? undefined);
  const body = (await req.json()) as Record<string, unknown>;

  if (body.action === "hitl_decide") {
    const runId = String(body.runId || "");
    const decision = body.decision === "reject" ? "reject" : "approve";
    const editedAmountUsd =
      typeof body.editedAmountUsd === "number" ? body.editedAmountUsd : undefined;
    const operatorNote =
      typeof body.operatorNote === "string" ? body.operatorNote : undefined;

    const updated = await decideHitlRun({
      runId,
      decision,
      actor: sessionUser?.name || "Operator",
      baseUrl: req.nextUrl.origin,
      editedAmountUsd,
      operatorNote,
      targetRun: isOfflineTestMode() ? (body.targetRun as PipelineRunRecord | undefined) : undefined,
      userId: sessionUser?.id,
    });
    if (!updated) {
      return NextResponse.json({ error: "Paused run not found" }, { status: 404 });
    }
    const snap = await getStateSnapshot(sessionUser?.id);
    return NextResponse.json({
      ok: true,
      run: updated,
      runs: snap.runs,
      dlq: snap.dlq,
      auditLog: snap.auditLog,
    });
  }

  if (body.action === "dlq_replay") {
    const dlqId = String(body.dlqId || "");
    const replayed = await healAndReplayDlq(dlqId, req.nextUrl.origin, sessionUser?.id);
    if (!replayed) {
      return NextResponse.json({ error: "DLQ entry not found" }, { status: 404 });
    }
    const snap = await getStateSnapshot(sessionUser?.id);
    return NextResponse.json({
      ok: true,
      replayed,
      runs: snap.runs,
      dlq: snap.dlq,
      auditLog: snap.auditLog,
    });
  }

  const parsed = RunRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid automation request", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  let event: IncomingEventPayload;
  if (parsed.data.event) {
    event = parsed.data.event as IncomingEventPayload;
  } else if (parsed.data.customPrompt && parsed.data.customPrompt.trim().length > 0) {
    const defaultFaults = {
      simulateRateLimit429: false,
      injectBrokenSchema: false,
      forceHitlPause: false,
      autoSelfHeal: true,
      ...parsed.data.faultOverrides,
    };
    event = buildCustomEvent(
      parsed.data.customPrompt.trim(),
      parsed.data.customAmountUsd ?? 185,
      defaultFaults
    );
  } else {
    const base = PROBLEM_SCENARIOS[parsed.data.scenarioIndex ?? 0];
    event = {
      ...base,
      faults: {
        ...base.faults,
        ...parsed.data.faultOverrides,
      },
    };
  }

  const run = await executePipelineRun(
    event,
    req.nextUrl.origin,
    parsed.data.byokApiKey,
    sessionUser?.id
  );
  const snap = await getStateSnapshot(sessionUser?.id);

  return NextResponse.json({
    ok: true,
    run,
    runs: snap.runs,
    dlq: snap.dlq,
    auditLog: snap.auditLog,
    spendUsedUsd: snap.spendUsedUsd,
  });
}
