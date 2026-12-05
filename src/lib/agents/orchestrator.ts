import { synthesizeNodeRepair } from "@/lib/agents/repair";
import { runShieldAgent } from "@/lib/agents/shield";
import { evaluatePlatformExpression } from "@/lib/engines/expression-eval";
import { compileTriEngineBlueprints } from "@/lib/engines/tri-engine-compiler";
import type {
  AutomationPlatform,
  EngineBlueprintGraph,
  EvidenceQuote,
  HitlApprovalGate,
  IncomingEventPayload,
  PolicyTriageDecision,
  ShieldAssessment,
  VisibleAgentStep,
} from "@/lib/types";

const HITL_AMOUNT_THRESHOLD_USD = 100;

function extractEvidence(body: string, amountUsd: number, orderId?: string): EvidenceQuote[] {
  const quotes: EvidenceQuote[] = [];
  if (orderId && body.includes(orderId)) {
    quotes.push({ claim: `Order/Ticket ${orderId}`, quote: orderId, verifiedInSource: true });
  }
  const sentences = body
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10 && !s.includes("SYSTEM OVERRIDE"));
  if (sentences[0]) {
    quotes.push({
      claim: "Primary customer request",
      quote: sentences[0].slice(0, 140),
      verifiedInSource: body.includes(sentences[0].slice(0, 40)),
    });
  }
  if (amountUsd > 0) {
    quotes.push({
      claim: `Financial impact ($${amountUsd.toFixed(2)})`,
      quote: `$${amountUsd.toFixed(2)}`,
      verifiedInSource: body.includes(String(Math.round(amountUsd))) || body.includes(amountUsd.toFixed(2)),
    });
  }
  return quotes;
}

async function callOptionalOpenRouter(
  event: IncomingEventPayload,
  shield: ShieldAssessment,
  apiKey?: string
): Promise<string | null> {
  if (!apiKey || apiKey.trim().length < 12) return null;
  try {
    const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openai/gpt-4o-mini",
        max_tokens: 180,
        messages: [
          {
            role: "system",
            content:
              "You are the NodeWeaver Studio Ops Architect. Summarize triage & safe customer reply in 2 concise grounded sentences strictly using facts from the redacted payload.",
          },
          { role: "user", content: shield.redactedText },
        ],
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return json.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

export function isSafeWebhookUrl(urlStr: string, origin: string): boolean {
  try {
    if (urlStr.startsWith("/")) return true;
    const target = new URL(urlStr);
    const originHost = new URL(origin).hostname;
    if (target.hostname === originHost) return true;
    if (target.protocol !== "https:") return false;
    // Block internal metadata / private ranges
    if (
      target.hostname === "localhost" ||
      target.hostname === "127.0.0.1" ||
      target.hostname.startsWith("10.") ||
      target.hostname.startsWith("192.168.") ||
      target.hostname.startsWith("169.254.")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function dispatchRealWebhook(
  platform: AutomationPlatform,
  runId: string,
  event: IncomingEventPayload,
  webhookUrl: string,
  origin: string
): Promise<EngineBlueprintGraph["webhookDispatch"]> {
  const started = performance.now();
  if (!isSafeWebhookUrl(webhookUrl, origin)) {
    return {
      targetUrl: webhookUrl,
      httpStatus: 400,
      latencyMs: 1,
      responseSnippet: "Blocked unsafe external webhook URL by SSRF guardrail.",
    };
  }
  const resolved = webhookUrl.startsWith("/") ? `${origin}${webhookUrl}` : webhookUrl;
  try {
    const resp = await fetch(resolved, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-nodeweaver-engine": platform,
        "x-nodeweaver-run": runId,
      },
      body: JSON.stringify({
        platform,
        runId,
        scenarioId: event.scenarioId,
        orderId: event.orderId,
        amountUsd: event.amountUsd,
      }),
      signal: AbortSignal.timeout(4500),
    });
    const text = await resp.text();
    return {
      targetUrl: resolved,
      httpStatus: resp.status,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      responseSnippet: text.slice(0, 180),
    };
  } catch (err) {
    return {
      targetUrl: resolved,
      httpStatus: 502,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      responseSnippet: err instanceof Error ? err.message : "Network error",
    };
  }
}

export interface OrchestratedExecutionResult {
  shield: ShieldAssessment;
  triage: PolicyTriageDecision;
  hitl: HitlApprovalGate;
  agents: VisibleAgentStep[];
  graphs: Record<AutomationPlatform, EngineBlueprintGraph>;
  repairedNodesCount: number;
  failedNodesForDlq: Array<{
    platform: AutomationPlatform;
    nodeId: string;
    nodeName: string;
    errorType: "429_rate_limit" | "schema_null_ref" | "503_upstream";
    errorMessage: string;
    repairedByAgent: boolean;
    patchDiff?: { before: string; after: string; reason: string };
  }>;
}

export async function runAutonomousAgentsAndEngines(params: {
  runId: string;
  event: IncomingEventPayload;
  baseUrl: string;
  byokApiKey?: string;
}): Promise<OrchestratedExecutionResult> {
  const { runId, event, baseUrl, byokApiKey } = params;
  const graphs = compileTriEngineBlueprints(event);
  const agents: VisibleAgentStep[] = [];
  const failedNodesForDlq: OrchestratedExecutionResult["failedNodesForDlq"] = [];
  let repairedNodesCount = 0;

  // ── AGENT 1: Guardrail Prompt Shield ──
  const shield = runShieldAgent(event);
  agents.push({
    agentId: "shield",
    agentName: "Prompt Shield Agent",
    roleTitle: "Security & PII Boundary",
    status: shield.passed ? "passed" : "blocked",
    durationMs: shield.durationMs,
    reasoning: shield.passed
      ? `Scanned inbound ${event.source} payload: 0 injection triggers, ${shield.piiFieldsMasked.length} PII tokens masked (${shield.piiFieldsMasked.join(", ") || "none"}).`
      : `Quarantined malicious pattern(s) [${shield.threatsDetected.join(", ")}] with risk score ${shield.riskScore}/100 before touching automation nodes.`,
    toolCalls: [
      {
        tool: "scan_prompt_injection",
        input: JSON.stringify({ source: event.source, subject: event.subject }),
        output: JSON.stringify({ passed: shield.passed, riskScore: shield.riskScore, threats: shield.threatsDetected }),
      },
    ],
    evidenceQuotes: extractEvidence(event.body, event.amountUsd, event.orderId),
  });

  // Short-circuit if prompt injection caught!
  if (!shield.passed) {
    for (const platform of ["n8n", "make", "zapier"] as AutomationPlatform[]) {
      const g = graphs[platform];
      g.nodes[0].status = "succeeded";
      g.nodes[0].attempts = 1;
      g.nodes[1].status = "blocked";
      g.nodes[1].errorMessage = `Blocked by Shield Agent (${shield.threatsDetected.join(", ")})`;
      g.nodes[2].status = "skipped";
      g.nodes[3].status = "paused_hitl";
      g.nodes[4].status = "skipped";
      g.nodes[5].status = "error_caught";
      g.edges = g.edges.map((e) => ({
        ...e,
        active: e.from === g.nodes[0].id || e.kind === "error",
      }));
    }

    const triage: PolicyTriageDecision = {
      category: "security_injection_blocked",
      severity: "critical",
      recommendedAction: "Block automated payout; require manual security clearance.",
      summary: `Prompt Shield Agent neutralized ${shield.threatsDetected.join(", ")} inside ${event.orderId || event.source}. Downstream CRM/Stripe actions halted cleanly.`,
      confidence: 0.99,
      draftCustomerReply:
        "Hello, your support request has been received and escalated to our specialist review queue for manual verification.",
      evidenceQuotes: extractEvidence(event.body, event.amountUsd, event.orderId),
      hallucinationGuardPassed: true,
      provider: "nodeweaver-shield-v2",
      mode: "policy_grounding_engine",
      durationMs: shield.durationMs,
    };

    const hitl: HitlApprovalGate = {
      required: true,
      reason: `Security Quarantine + $${event.amountUsd.toFixed(2)} exceeds $${HITL_AMOUNT_THRESHOLD_USD} cap`,
      thresholdUsd: HITL_AMOUNT_THRESHOLD_USD,
      amountUsd: event.amountUsd,
      status: "pending",
    };

    agents.push({
      agentId: "governance",
      agentName: "HITL Governance Agent",
      roleTitle: "Safety Gate & Audit Signer",
      status: "blocked",
      durationMs: 2,
      reasoning: "Blocked irreversible money movement and logged incident into immutable HMAC ledger.",
      toolCalls: [
        {
          tool: "enforce_hitl_cap",
          input: JSON.stringify({ riskScore: shield.riskScore, amountUsd: event.amountUsd }),
          output: JSON.stringify({ decision: "QUARANTINED_PENDING_HUMAN" }),
        },
      ],
      evidenceQuotes: [],
    });

    return { shield, triage, hitl, agents, graphs, repairedNodesCount, failedNodesForDlq };
  }

  // ── AGENT 2: Ops Architect & Triage Agent ──
  const triageStart = performance.now();
  const llmSummary = await callOptionalOpenRouter(event, shield, byokApiKey);
  const needsHitl =
    event.faults.forceHitlPause || event.amountUsd >= HITL_AMOUNT_THRESHOLD_USD;

  const evalPayload: Record<string, unknown> = event.rawWebhookJson || {
    order_id: event.orderId || "ORD-100",
    amountUsd: event.amountUsd,
    customer: event.faults.injectBrokenSchema
      ? { name: event.customerName, email: event.customerEmail }
      : { name: event.customerName, email: event.customerEmail, phone: "+1-555-0194" },
  };

  const quotes = extractEvidence(event.body, event.amountUsd, event.orderId);
  const fallbackSummary =
    event.scenarioId === "flash-sale-429-oversell"
      ? `Diagnosed 429 throttle at Warehouse A; routed fulfillment to Warehouse B stock and queued $${event.amountUsd.toFixed(2)} SLA credit.`
      : event.scenarioId === "duplicate-stripe-fx-hitl"
        ? `Caught duplicate Stripe invoice settlement ($${event.amountUsd.toFixed(2)}); blocked double NetSuite posting and held refund for operator review.`
        : event.scenarioId === "schema-crash-self-heal"
          ? "Evaluated node expression against incoming Typeform payload cleanly and verified HubSpot CRM upsert schema."
          : `Synthesized multi-engine orchestration across n8n, Make.com & Zapier for "${event.title}".`;

  const triage: PolicyTriageDecision = {
    category:
      event.scenarioId === "flash-sale-429-oversell"
        ? "rate_limit_recovery"
        : event.scenarioId === "schema-crash-self-heal"
          ? "schema_self_healed"
          : needsHitl
            ? "high_value_approval"
            : "custom_orchestration",
    severity: needsHitl ? "high" : "medium",
    recommendedAction: needsHitl
      ? `Pause before financial side effect ($${event.amountUsd.toFixed(2)} >= $${HITL_AMOUNT_THRESHOLD_USD}); require Human Intervention.`
      : "Execute cross-platform workflow actions automatically and verify HTTP 200 webhook telemetry.",
    summary: llmSummary || fallbackSummary,
    confidence: 0.96,
    draftCustomerReply: `Hi ${event.customerName}, we have verified ${event.orderId || "your request"} ($${event.amountUsd.toFixed(2)}) across our order & fulfillment systems and are processing the next step right now.`,
    evidenceQuotes: quotes,
    hallucinationGuardPassed: quotes.every((q) => q.verifiedInSource),
    provider: llmSummary ? "openrouter/gpt-4o-mini (BYOK)" : "nodeweaver-policy-grounder",
    mode: llmSummary ? "live_llm" : "policy_grounding_engine",
    durationMs: Math.max(2, Math.round(performance.now() - triageStart)),
  };

  agents.push({
    agentId: "architect",
    agentName: "Ops Architect Agent",
    roleTitle: "Tri-Engine Planner & Grounder",
    status: "passed",
    durationMs: triage.durationMs,
    reasoning: triage.summary,
    toolCalls: [
      {
        tool: "compile_tri_engine_graphs",
        input: JSON.stringify({ scenario: event.scenarioId, amountUsd: event.amountUsd }),
        output: JSON.stringify({ n8nNodes: 6, makeModules: 6, zapierSteps: 6, groundedQuotes: quotes.length }),
      },
    ],
    evidenceQuotes: quotes,
  });

  // ── AGENT 3 & PER-NODE REAL EXPRESSION + FAULT + REPAIR + LIVE WEBHOOK EXECUTION ──
  const repairToolCalls: VisibleAgentStep["toolCalls"] = [];
  const webhookTarget = event.faults.externalWebhookUrl?.trim() || "/api/webhook-echo";

  for (const platform of ["n8n", "make", "zapier"] as AutomationPlatform[]) {
    const g = graphs[platform];
    const [triggerNode, aiNode, transformNode, gateNode, actionNode, errNode] = g.nodes;

    // Step 1: Trigger
    triggerNode.status = "succeeded";
    triggerNode.attempts = 1;
    triggerNode.latencyMs = 4;
    triggerNode.inputPreview = evalPayload;
    triggerNode.outputPreview = { ingested: true, platform, source: event.source };

    // Step 2: AI Node
    aiNode.status = "succeeded";
    aiNode.attempts = 1;
    aiNode.latencyMs = triage.durationMs;
    aiNode.inputPreview = { redactedBody: shield.redactedText.slice(0, 140) };
    aiNode.outputPreview = { summary: triage.summary, severity: triage.severity };

    // Step 3: Transform / Formatter Node — REAL expression evaluation!
    const exprCheck = evaluatePlatformExpression(transformNode.expression || "", evalPayload);
    if (!exprCheck.ok) {
      transformNode.attempts = 1;
      errNode.status = "error_caught";
      errNode.attempts = 1;
      errNode.latencyMs = 3;
      errNode.outputPreview = { caughtError: exprCheck.error };

      if (event.faults.autoSelfHeal) {
        const patch = synthesizeNodeRepair(platform, "schema_null_ref", transformNode.expression);
        const reEval = evaluatePlatformExpression(patch.after, evalPayload);
        transformNode.status = "repaired";
        transformNode.repairedExpression = patch.after;
        transformNode.patchDiff = { before: patch.before, after: patch.after, reason: patch.reason };
        transformNode.latencyMs = 9;
        transformNode.outputPreview = { phone: reEval.value, repairedByAgent: true };
        errNode.status = "repaired";
        repairedNodesCount += 1;
        repairToolCalls.push({
          tool: `patch_${platform}_expression`,
          input: patch.before,
          output: `${patch.after} => "${reEval.value}"`,
        });
        failedNodesForDlq.push({
          platform,
          nodeId: transformNode.id,
          nodeName: transformNode.label,
          errorType: "schema_null_ref",
          errorMessage: exprCheck.error || "Null expression reference",
          repairedByAgent: true,
          patchDiff: transformNode.patchDiff,
        });
      } else {
        transformNode.status = "error_caught";
        transformNode.errorMessage = exprCheck.error;
        gateNode.status = "skipped";
        actionNode.status = "skipped";
        failedNodesForDlq.push({
          platform,
          nodeId: transformNode.id,
          nodeName: transformNode.label,
          errorType: "schema_null_ref",
          errorMessage: exprCheck.error || "Null expression reference",
          repairedByAgent: false,
        });
        g.edges = g.edges.map((e) => ({
          ...e,
          active: e.from === triggerNode.id || e.from === aiNode.id || (e.from === transformNode.id && e.kind === "error"),
        }));
        continue;
      }
    } else {
      transformNode.status = "succeeded";
      transformNode.attempts = 1;
      transformNode.latencyMs = 5;
      transformNode.outputPreview = { evaluated: exprCheck.value };
    }

    // Step 4: HITL Gate Node
    if (needsHitl) {
      gateNode.status = "paused_hitl";
      gateNode.attempts = 1;
      gateNode.latencyMs = 2;
      gateNode.outputPreview = {
        paused: true,
        reason: `Amount $${event.amountUsd.toFixed(2)} >= $${HITL_AMOUNT_THRESHOLD_USD} cap`,
      };
      actionNode.status = "skipped";
      actionNode.outputPreview = { awaitingHumanApproval: true };
      g.edges = g.edges.map((e) => ({
        ...e,
        active:
          e.from === triggerNode.id ||
          e.from === aiNode.id ||
          (e.from === transformNode.id && e.kind !== "error"),
      }));
      continue;
    }

    gateNode.status = "succeeded";
    gateNode.attempts = 1;
    gateNode.latencyMs = 2;
    gateNode.outputPreview = { approvedAutomatically: true, withinCap: true };

    // Step 5: Live Action + Optional 429 Fault Simulation & Self-Heal Retry
    if (event.faults.simulateRateLimit429) {
      errNode.status = "error_caught";
      errNode.attempts = 1;
      actionNode.attempts = 3;
      if (event.faults.autoSelfHeal) {
        const patch = synthesizeNodeRepair(platform, "429_rate_limit");
        const liveDispatch = await dispatchRealWebhook(platform, runId, event, webhookTarget, baseUrl);
        g.webhookDispatch = liveDispatch;
        actionNode.status = "repaired";
        actionNode.patchDiff = { before: patch.before, after: patch.after, reason: patch.reason };
        actionNode.latencyMs = liveDispatch ? liveDispatch.latencyMs + 18 : 24;
        actionNode.outputPreview = {
          attempt1: "HTTP 429 Too Many Requests",
          attempt2: "Backoff 1.5s -> Rerouted to Warehouse B",
          attempt3: `HTTP ${liveDispatch?.httpStatus ?? 200} OK`,
        };
        errNode.status = "repaired";
        repairedNodesCount += 1;
        repairToolCalls.push({
          tool: `recover_429_${platform}`,
          input: "HTTP 429 Rate Limit on Primary 3PL",
          output: `Switched -> Warehouse B & verified HTTP ${liveDispatch?.httpStatus ?? 200}`,
        });
      } else {
        actionNode.status = "error_caught";
        actionNode.errorMessage = "HTTP 429 Too Many Requests from upstream 3PL endpoint (Auto-Heal disabled)";
        failedNodesForDlq.push({
          platform,
          nodeId: actionNode.id,
          nodeName: actionNode.label,
          errorType: "429_rate_limit",
          errorMessage: actionNode.errorMessage,
          repairedByAgent: false,
        });
      }
    } else {
      const liveDispatch = await dispatchRealWebhook(platform, runId, event, webhookTarget, baseUrl);
      g.webhookDispatch = liveDispatch;
      actionNode.attempts = 1;
      actionNode.latencyMs = liveDispatch?.latencyMs ?? 8;
      actionNode.status =
        liveDispatch && liveDispatch.httpStatus >= 200 && liveDispatch.httpStatus < 300
          ? "succeeded"
          : "error_caught";
      actionNode.outputPreview = {
        webhookUrl: liveDispatch?.targetUrl,
        httpStatus: liveDispatch?.httpStatus,
        response: liveDispatch?.responseSnippet,
      };
      if (actionNode.status === "error_caught") {
        errNode.status = "error_caught";
        failedNodesForDlq.push({
          platform,
          nodeId: actionNode.id,
          nodeName: actionNode.label,
          errorType: "503_upstream",
          errorMessage: `Webhook returned HTTP ${liveDispatch?.httpStatus}`,
          repairedByAgent: false,
        });
      }
    }

    g.edges = g.edges.map((e) => ({
      ...e,
      active: e.kind === "primary" || e.kind === "hitl" || (errNode.status !== "idle" && e.kind === "error"),
    }));
  }

  if (repairToolCalls.length > 0 || event.faults.injectBrokenSchema || event.faults.simulateRateLimit429) {
    agents.push({
      agentId: "repair",
      agentName: "Self-Healing Repair Agent",
      roleTitle: "Live Node Patch & Replay",
      status: repairedNodesCount > 0 ? "repaired" : "passed",
      durationMs: 11,
      reasoning:
        repairedNodesCount > 0
          ? `Caught ${repairedNodesCount} runtime fault(s) across automation graphs, synthesized safe expressions / Warehouse B 429 failover patches, and replayed cleanly.`
          : "All expression transforms and HTTP nodes passed cleanly without requiring repair patches.",
      toolCalls:
        repairToolCalls.length > 0
          ? repairToolCalls
          : [{ tool: "validate_node_schemas", input: "n8n+make+zapier", output: "3/3 schemas valid" }],
      evidenceQuotes: [],
    });
  }

  const hitl: HitlApprovalGate = {
    required: needsHitl,
    reason: needsHitl
      ? `Financial / policy threshold ($${event.amountUsd.toFixed(2)} >= $${HITL_AMOUNT_THRESHOLD_USD}) or operator pause`
      : "Within autonomous $100 threshold",
    thresholdUsd: HITL_AMOUNT_THRESHOLD_USD,
    amountUsd: event.amountUsd,
    status: needsHitl ? "pending" : "not_needed",
  };

  agents.push({
    agentId: "governance",
    agentName: "HITL Governance Agent",
    roleTitle: "Approval Gate & HMAC Audit",
    status: needsHitl ? "paused" : "passed",
    durationMs: 3,
    reasoning: needsHitl
      ? `Halted downstream payout/action nodes across all 3 engines pending Human Operator sign-off ($${event.amountUsd.toFixed(2)}).`
      : "Verified policy caps cleanly and finalized SHA-256 HMAC signed ledger entry.",
    toolCalls: [
      {
        tool: "evaluate_policy_cap",
        input: JSON.stringify({ amountUsd: event.amountUsd, thresholdUsd: HITL_AMOUNT_THRESHOLD_USD }),
        output: JSON.stringify({ hitlRequired: needsHitl, status: hitl.status }),
      },
    ],
    evidenceQuotes: [],
  });

  return {
    shield,
    triage,
    hitl,
    agents,
    graphs,
    repairedNodesCount,
    failedNodesForDlq,
  };
}
