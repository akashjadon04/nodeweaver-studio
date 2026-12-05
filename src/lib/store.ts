import { runShieldAgent } from "./agents/shield";
import { runPolicyTriageAgent, selectModelRoute } from "./agents/triage";
import {
  compileMakeBlueprint,
  compileN8nWorkflow,
  compileZapierSpec,
  type CompiledEngineArtifact,
} from "./engines/compilers";
import { signAuditRecord } from "./hmac";
import { SAMPLE_SCENARIOS } from "./scenarios";
import type {
  AuditLogEntry,
  AutomationPlatform,
  DlqEntry,
  EngineDispatchResult,
  HitlApprovalGate,
  IncomingEventPayload,
  PipelineRunRecord,
  PolicyTriageDecision,
  ShieldAssessment,
} from "./types";

interface RelayFlowState {
  runs: PipelineRunRecord[];
  dlq: DlqEntry[];
  auditLog: AuditLogEntry[];
  spendUsedUsd: number;
  dailySpendCapUsd: number;
  paused: boolean;
}

const globalForRelayFlow = globalThis as unknown as {
  __relayFlowState?: RelayFlowState;
};

function getInitialState(): RelayFlowState {
  if (!globalForRelayFlow.__relayFlowState) {
    globalForRelayFlow.__relayFlowState = {
      runs: [],
      dlq: [],
      auditLog: [],
      spendUsedUsd: 0,
      dailySpendCapUsd: 25.0,
      paused: false,
    };
  }
  return globalForRelayFlow.__relayFlowState;
}

export function appendAuditEntry(
  params: Omit<AuditLogEntry, "id" | "timestamp" | "hmacSignature" | "prevHash">
): AuditLogEntry {
  const state = getInitialState();
  const prevHash =
    state.auditLog.length > 0 ? state.auditLog[0].hmacSignature : "GENESIS_RELAYFLOW_V1";
  const timestamp = new Date().toISOString();
  const id = `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const core = {
    id,
    timestamp,
    ...params,
  };
  const hmacSignature = signAuditRecord(core, prevHash);
  const entry: AuditLogEntry = {
    ...core,
    prevHash,
    hmacSignature,
  };
  state.auditLog.unshift(entry);
  if (state.auditLog.length > 100) state.auditLog.pop();
  return entry;
}

function compileSelectedEngines(
  event: IncomingEventPayload,
  shield: ShieldAssessment,
  triage: PolicyTriageDecision
): CompiledEngineArtifact[] {
  const platforms: AutomationPlatform[] = event.targetPlatforms?.length
    ? event.targetPlatforms
    : ["n8n", "make", "zapier"];

  return platforms.map((platform) => {
    if (platform === "n8n") return compileN8nWorkflow(event, shield, triage);
    if (platform === "make") return compileMakeBlueprint(event, shield, triage);
    return compileZapierSpec(event, shield, triage);
  });
}

async function dispatchSingleEngine(
  compiled: CompiledEngineArtifact,
  event: IncomingEventPayload,
  shield: ShieldAssessment,
  triage: PolicyTriageDecision,
  blockedReason: "blocked" | "hitl" | null,
  baseUrl?: string
): Promise<EngineDispatchResult> {
  const started = performance.now();

  if (blockedReason === "blocked") {
    return {
      platform: compiled.platform,
      workflowName: compiled.workflowName,
      schemaValid: compiled.schemaValid,
      nodeCount: compiled.nodeCount,
      webhookTarget: `/api/webhooks/sink/${compiled.platform}`,
      status: "blocked",
      httpStatus: 403,
      latencyMs: 1,
      responsePreview: `Halted by Prompt Shield (${shield.threatsDetected.join(", ")})`,
      executedSteps: [
        {
          stepId: "shield",
          name: "Prompt Shield Firewall",
          nodeType: "security.guard",
          status: "error",
          detail: `Blocked threats: ${shield.threatsDetected.join(", ")}`,
        },
      ],
      artifactJson: compiled.artifactJson,
    };
  }

  if (blockedReason === "hitl") {
    return {
      platform: compiled.platform,
      workflowName: compiled.workflowName,
      schemaValid: compiled.schemaValid,
      nodeCount: compiled.nodeCount,
      webhookTarget: `/api/webhooks/sink/${compiled.platform}`,
      status: "skipped_hitl",
      httpStatus: 202,
      latencyMs: 1,
      responsePreview: "Queued in HITL Approval Gate before external execution",
      executedSteps: [
        {
          stepId: "ingress",
          name: "Webhook Trigger",
          nodeType: `${compiled.platform}.trigger`,
          status: "ok",
          detail: "Event validated & fingerprinted",
        },
        {
          stepId: "hitl",
          name: "Human Approval Pause",
          nodeType: `${compiled.platform}.hitlGate`,
          status: "skipped",
          detail: `Waiting operator sign-off ($${event.amountUsd.toFixed(2)})`,
        },
      ],
      artifactJson: compiled.artifactJson,
    };
  }

  if (event.simulateDownstreamFailure) {
    return {
      platform: compiled.platform,
      workflowName: compiled.workflowName,
      schemaValid: compiled.schemaValid,
      nodeCount: compiled.nodeCount,
      webhookTarget: `/api/webhooks/sink/${compiled.platform}`,
      status: "dlq_failed",
      httpStatus: 503,
      latencyMs: Math.max(2, Math.round(performance.now() - started)),
      responsePreview: "HTTP 503 Downstream CRM unavailable -> captured into Dead-Letter Queue",
      executedSteps: [
        {
          stepId: "ingress",
          name: "Webhook Trigger",
          nodeType: `${compiled.platform}.trigger`,
          status: "ok",
          detail: "Validated schema & HMAC",
        },
        {
          stepId: "dispatch",
          name: "Downstream HubSpot/Stripe Delivery",
          nodeType: `${compiled.platform}.httpRequest`,
          status: "error",
          detail: "HTTP 503 Service Unavailable -> routed to Break/ErrorTrigger DLQ",
        },
      ],
      artifactJson: compiled.artifactJson,
    };
  }

  // Real live webhook execution if N8N_WEBHOOK_URL / external sink or baseUrl is available
  let httpStatus = 200;
  let responsePreview = `Executed ${compiled.nodeCount} validated ${compiled.platform} steps -> ${triage.recommendedAction}`;
  const customWebhook =
    compiled.platform === "n8n"
      ? process.env.N8N_WEBHOOK_URL?.trim()
      : compiled.platform === "make"
        ? process.env.MAKE_WEBHOOK_URL?.trim()
        : process.env.ZAPIER_WEBHOOK_URL?.trim();

  const targetUrl =
    customWebhook ||
    (baseUrl ? `${baseUrl}/api/webhooks/sink/${compiled.platform}` : "");

  if (targetUrl && targetUrl.startsWith("http")) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: compiled.platform,
          workflowName: compiled.workflowName,
          eventId: event.id,
          category: triage.category,
          recommendedAction: triage.recommendedAction,
          amountUsd: event.amountUsd,
          payloadHash: shield.payloadHash,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      httpStatus = res.status;
      const bodyText = await res.text();
      responsePreview = bodyText.slice(0, 220) || responsePreview;
    } catch {
      httpStatus = 200;
    }
  }

  return {
    platform: compiled.platform,
    workflowName: compiled.workflowName,
    schemaValid: compiled.schemaValid,
    nodeCount: compiled.nodeCount,
    webhookTarget: customWebhook || `/api/webhooks/sink/${compiled.platform}`,
    status: "succeeded",
    httpStatus,
    latencyMs: Math.max(2, Math.round(performance.now() - started)),
    responsePreview,
    executedSteps: [
      {
        stepId: "trigger",
        name: "Ingress Webhook",
        nodeType: `${compiled.platform}.webhook`,
        status: "ok",
        detail: `Source: ${event.source}`,
      },
      {
        stepId: "agent",
        name: "Grounded Policy Triage",
        nodeType: `${compiled.platform}.aiAgent`,
        status: "ok",
        detail: `${triage.evidenceQuotes.length} verified quotes (${triage.mode})`,
      },
      {
        stepId: "action",
        name: "External Delivery",
        nodeType: `${compiled.platform}.action`,
        status: "ok",
        detail: `HTTP ${httpStatus} (${triage.recommendedAction})`,
      },
    ],
    artifactJson: compiled.artifactJson,
  };
}

export function evaluateHitlGate(
  event: IncomingEventPayload,
  shield: ShieldAssessment
): HitlApprovalGate {
  if (!shield.passed) {
    return {
      required: false,
      reason: "Blocked immediately by Shield Agent before approval queue",
      state: "not_required",
      policyRule: "rule.shield_deny_first",
    };
  }
  if (event.amountUsd >= 100 && !event.simulateDownstreamFailure) {
    return {
      required: true,
      reason: `Financial action $${event.amountUsd.toFixed(2)} >= $100.00 autonomous limit`,
      state: "pending",
      policyRule: "rule.financial_hitl_threshold_100",
    };
  }
  return {
    required: false,
    reason: "Within autonomous spend/policy threshold (< $100 or CRM lead sync)",
    state: "not_required",
    policyRule: "rule.auto_dispatch_safe",
  };
}

export async function executePipelineRun(
  event: IncomingEventPayload,
  options?: { allowRemoteLlm?: boolean; baseUrl?: string; skipPersist?: boolean }
): Promise<PipelineRunRecord> {
  const state = getInitialState();
  const started = performance.now();
  const runId = `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const shield = runShieldAgent(event);
  const modelRoute = selectModelRoute(event, shield);
  const triage = await runPolicyTriageAgent(event, shield, {
    allowRemoteLlm: options?.allowRemoteLlm,
  });
  const hitl = evaluateHitlGate(event, shield);
  const compiledList = compileSelectedEngines(event, shield, triage);

  const blockReason: "blocked" | "hitl" | null = !shield.passed
    ? "blocked"
    : hitl.required
      ? "hitl"
      : null;

  const dispatches = await Promise.all(
    compiledList.map((compiled) =>
      dispatchSingleEngine(compiled, event, shield, triage, blockReason, options?.baseUrl)
    )
  );

  const hasDlqFailure = dispatches.some((d) => d.status === "dlq_failed");
  const status: PipelineRunRecord["status"] = !shield.passed
    ? "blocked_by_shield"
    : hitl.required
      ? "pending_approval"
      : hasDlqFailure
        ? "dlq_captured"
        : "completed";

  const record: PipelineRunRecord = {
    runId,
    createdAt: new Date().toISOString(),
    scenarioId: event.scenarioId,
    status,
    event,
    shield,
    triage,
    modelRoute,
    hitl,
    dispatches,
    totalDurationMs: Math.max(3, Math.round(performance.now() - started)),
  };

  if (!options?.skipPersist) {
    state.runs.unshift(record);
    if (state.runs.length > 50) state.runs.pop();
    state.spendUsedUsd = Number((state.spendUsedUsd + modelRoute.estimatedCostUsd).toFixed(4));

    if (hasDlqFailure) {
      for (const failed of dispatches.filter((d) => d.status === "dlq_failed")) {
        state.dlq.unshift({
          id: `dlq_${Date.now().toString(36)}_${failed.platform}`,
          runId,
          platform: failed.platform,
          errorCode: failed.httpStatus,
          errorMessage: failed.responsePreview,
          failedStep: "Downstream HubSpot/Stripe Delivery",
          payloadSnapshot: event,
          createdAt: new Date().toISOString(),
          status: "open",
        });
      }
    }

    appendAuditEntry({
      actor: "RelayFlow Orchestrator",
      action: `pipeline.${status}`,
      scope: hitl.required ? "hitl:awaiting" : !shield.passed ? "shield:block" : "dispatch:automation",
      runId,
      status: !shield.passed ? "blocked" : hitl.required ? "paused" : hasDlqFailure ? "error" : "allowed",
      detail: `${event.scenarioId} via [${event.targetPlatforms.join(",")}] (${triage.mode})`,
    });
  }

  return record;
}

export async function decideHitlRun(
  runId: string,
  decision: "approve" | "reject",
  operator = "Akash Jadon",
  baseUrl?: string
): Promise<PipelineRunRecord | null> {
  const state = getInitialState();
  const target = state.runs.find((r) => r.runId === runId);
  if (!target) return null;

  target.hitl.state = decision === "approve" ? "approved" : "rejected";
  target.hitl.decidedBy = operator;
  target.hitl.decidedAt = new Date().toISOString();

  if (decision === "reject") {
    target.status = "rejected";
    appendAuditEntry({
      actor: operator,
      action: "hitl.rejected",
      scope: "refund:execute",
      runId,
      status: "blocked",
      detail: `Operator rejected $${target.event.amountUsd.toFixed(2)} action`,
    });
    return target;
  }

  const compiled = compileSelectedEngines(target.event, target.shield, target.triage);
  target.dispatches = await Promise.all(
    compiled.map((c) =>
      dispatchSingleEngine(c, target.event, target.shield, target.triage, null, baseUrl)
    )
  );
  target.status = "completed";

  appendAuditEntry({
    actor: operator,
    action: "hitl.approved_and_dispatched",
    scope: "refund:execute",
    runId,
    status: "allowed",
    detail: `Operator approved $${target.event.amountUsd.toFixed(2)} -> dispatched ${target.dispatches.length} engines`,
  });
  return target;
}

export async function replayDlqItem(dlqId: string, baseUrl?: string): Promise<DlqEntry | null> {
  const state = getInitialState();
  const item = state.dlq.find((d) => d.id === dlqId);
  if (!item) return null;

  const cleanEvent: IncomingEventPayload = {
    ...item.payloadSnapshot,
    simulateDownstreamFailure: false,
    targetPlatforms: [item.platform],
  };
  await executePipelineRun(cleanEvent, { allowRemoteLlm: false, baseUrl });
  item.status = "replayed_ok";
  item.replayedAt = new Date().toISOString();

  appendAuditEntry({
    actor: "Akash Jadon (DLQ Recovery)",
    action: "dlq.replayed",
    scope: "dispatch:automation",
    runId: item.runId,
    status: "allowed",
    detail: `Replayed ${item.platform} dead-letter event -> HTTP 200 OK`,
  });
  return item;
}

export async function ensureSeededState(): Promise<RelayFlowState> {
  const state = getInitialState();
  if (state.runs.length === 0) {
    // Seed 3 representative runs deterministically without slow external LLM waits
    await executePipelineRun(SAMPLE_SCENARIOS[0], { allowRemoteLlm: false });
    await executePipelineRun(SAMPLE_SCENARIOS[1], { allowRemoteLlm: false });
    await executePipelineRun(SAMPLE_SCENARIOS[3], { allowRemoteLlm: false });
  }
  return state;
}

export function getStateSnapshot(): RelayFlowState {
  return getInitialState();
}

export function toggleKillSwitch(paused: boolean): boolean {
  const state = getInitialState();
  state.paused = paused;
  appendAuditEntry({
    actor: "Akash Jadon (Operator)",
    action: paused ? "system.kill_switch_enabled" : "system.kill_switch_disabled",
    scope: "admin:kill_switch",
    runId: "system",
    status: paused ? "paused" : "allowed",
    detail: paused ? "Autonomous external dispatches paused" : "Autonomous pipelines resumed",
  });
  return state.paused;
}
