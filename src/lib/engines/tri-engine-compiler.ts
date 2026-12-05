import type {
  AutomationPlatform,
  EngineBlueprintGraph,
  IncomingEventPayload,
  VisualEdgeSpec,
  VisualNodeSpec,
} from "@/lib/types";

interface BlueprintTemplateParams {
  sourceLabel: string;
  targetAppLabel: string;
  secondaryAppLabel: string;
  thresholdUsd: number;
  brokenExpression: boolean;
}

function inferTemplateParams(event: IncomingEventPayload): BlueprintTemplateParams {
  const text = `${event.title} ${event.subject} ${event.body} ${event.customPrompt || ""}`.toLowerCase();

  let sourceLabel = "Shopify Webhook";
  if (text.includes("hubspot") && !text.includes("shopify")) sourceLabel = "HubSpot Webhook";
  else if (text.includes("stripe") || text.includes("invoice")) sourceLabel = "Stripe Webhook";
  else if (text.includes("typeform") || text.includes("lead")) sourceLabel = "Typeform Intake";
  else if (text.includes("zendesk") || text.includes("ticket")) sourceLabel = "Zendesk Ticket";

  let targetAppLabel = "HubSpot CRM";
  let secondaryAppLabel = "Slack #ops-alerts";
  if (text.includes("hubspot") && text.includes("slack")) {
    targetAppLabel = "HubSpot CRM";
    secondaryAppLabel = "Slack #ops-alerts";
  } else if (text.includes("clearbit") && text.includes("slack")) {
    targetAppLabel = "Slack #sales-alerts";
    secondaryAppLabel = "Clearbit Enrich";
  } else if (text.includes("stripe") || text.includes("refund")) {
    targetAppLabel = "Stripe Refund API";
    secondaryAppLabel = "NetSuite Ledger";
  } else if (text.includes("airtable")) {
    targetAppLabel = "Airtable Ops Base";
    secondaryAppLabel = "Gmail Reply";
  } else if (text.includes("slack") || text.includes("hubspot")) {
    targetAppLabel = "HubSpot CRM";
    secondaryAppLabel = "Slack #ops-alerts";
  }

  return {
    sourceLabel,
    targetAppLabel,
    secondaryAppLabel,
    thresholdUsd: 100,
    brokenExpression: Boolean(event.faults.injectBrokenSchema),
  };
}

export function compileTriEngineBlueprints(
  event: IncomingEventPayload
): Record<AutomationPlatform, EngineBlueprintGraph> {
  const params = inferTemplateParams(event);
  const unsafeExpr = "={{ $json.customer.phone.replace(/[^0-9+]/g, '') }}";
  const safeExpr = "={{ $json.customer?.phone ? String($json.customer.phone).replace(/[^0-9+]/g,'') : 'UNLISTED' }}";

  // ── 1. n8n Native Graph ──
  const n8nNodes: VisualNodeSpec[] = [
    {
      id: "n8n_1",
      platform: "n8n",
      label: params.sourceLabel,
      appName: params.sourceLabel.split(" ")[0],
      nativeType: "n8n-nodes-base.webhook",
      role: "trigger",
      x: 24,
      y: 36,
      retryPolicy: "Idempotency-Key SHA256",
      config: { httpMethod: "POST", path: `/webhook/${event.scenarioId}`, responseMode: "onReceived" },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "n8n_2",
      platform: "n8n",
      label: "Shield + Architect AI",
      appName: "LangChain Agent",
      nativeType: "@n8n/n8n-nodes-langchain.agent",
      role: "agent",
      x: 240,
      y: 36,
      expression: "={{ $json.body }}",
      retryPolicy: "Max 2 steps · Spend cap $0.05",
      config: { model: "claude-3-7-sonnet / grounded-policy", tools: ["shield_scan", "quote_ground"] },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "n8n_3",
      platform: "n8n",
      label: "Normalize Contact",
      appName: "n8n Code",
      nativeType: "n8n-nodes-base.set",
      role: "condition",
      x: 456,
      y: 36,
      expression: params.brokenExpression ? unsafeExpr : safeExpr,
      retryPolicy: "Schema Guard",
      errorHandlerTarget: "n8n_err",
      config: { keepOnlySet: true, phoneExpression: params.brokenExpression ? unsafeExpr : safeExpr },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "n8n_4",
      platform: "n8n",
      label: `Policy IF >= $${params.thresholdUsd}`,
      appName: "HITL Gate",
      nativeType: "n8n-nodes-base.if",
      role: "hitl_gate",
      x: 672,
      y: 36,
      expression: `={{ $json.amountUsd >= ${params.thresholdUsd} }}`,
      retryPolicy: "Human Pause Required",
      config: { thresholdUsd: params.thresholdUsd, holdOnExceed: true },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "n8n_5",
      platform: "n8n",
      label: params.targetAppLabel,
      appName: params.targetAppLabel.split(" ")[0],
      nativeType: "n8n-nodes-base.httpRequest",
      role: "action",
      x: 888,
      y: 36,
      retryPolicy: "retryOnFail: 3 (1.5s)",
      errorHandlerTarget: "n8n_err",
      config: { method: "POST", retryOnFail: true, maxTries: 3, waitBetweenTries: 1500 },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "n8n_err",
      platform: "n8n",
      label: "ErrorTrigger -> Self-Heal",
      appName: "Repair + DLQ",
      nativeType: "n8n-nodes-base.errorTrigger",
      role: "error_handler",
      x: 564,
      y: 176,
      retryPolicy: "Auto-Patch + Replay",
      config: { errorWorkflow: "Self-Heal + DLQ Ledger", slackAlert: "#automation-ops" },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
  ];

  const n8nEdges: VisualEdgeSpec[] = [
    { id: "ne1", from: "n8n_1", to: "n8n_2", kind: "primary" },
    { id: "ne2", from: "n8n_2", to: "n8n_3", kind: "primary" },
    { id: "ne3", from: "n8n_3", to: "n8n_4", kind: "primary" },
    { id: "ne4", from: "n8n_4", to: "n8n_5", label: "Auto / Approved", kind: "hitl" },
    { id: "ne5", from: "n8n_3", to: "n8n_err", label: "Schema Fault", kind: "error" },
    { id: "ne6", from: "n8n_5", to: "n8n_err", label: "429 / 503", kind: "error" },
  ];

  const n8nNativeJson: Record<string, unknown> = {
    name: `NodeWeaver (${event.title}) — n8n`,
    nodes: n8nNodes.map((n) => ({
      id: n.id,
      name: n.label,
      type: n.nativeType,
      typeVersion: 2,
      position: [n.x, n.y],
      parameters: n.config,
      retryOnFail: n.role === "action",
      maxTries: n.role === "action" ? 3 : 1,
    })),
    connections: {
      [n8nNodes[0].label]: { main: [[{ node: n8nNodes[1].label, type: "main", index: 0 }]] },
      [n8nNodes[1].label]: { main: [[{ node: n8nNodes[2].label, type: "main", index: 0 }]] },
      [n8nNodes[2].label]: { main: [[{ node: n8nNodes[3].label, type: "main", index: 0 }]] },
      [n8nNodes[3].label]: { main: [[{ node: n8nNodes[4].label, type: "main", index: 0 }]] },
    },
    settings: { executionOrder: "v1", errorWorkflow: "Self-Heal + DLQ Ledger" },
  };

  // ── 2. Make.com Native Graph ──
  const makeExpr = params.brokenExpression
    ? "{{replace(1.customer.phone; '/[^0-9+]/g'; '')}}"
    : "{{ifempty(1.customer.phone; 'UNLISTED')}}";

  const makeNodes: VisualNodeSpec[] = [
    {
      id: "make_1",
      platform: "make",
      label: params.sourceLabel,
      appName: "gateway:CustomWebHook",
      nativeType: "gateway:CustomWebHook",
      role: "trigger",
      x: 24,
      y: 36,
      retryPolicy: "Sequential Queue",
      config: { hook: event.source, maxResults: 1 },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "make_2",
      platform: "make",
      label: "AI Triage Agent",
      appName: "openai:CreateCompletion",
      nativeType: "ai:PolicyTriageModule",
      role: "agent",
      x: 240,
      y: 36,
      expression: "{{1.body}}",
      retryPolicy: "Shield Verified",
      config: { model: "claude-3-7-sonnet / grounded-policy" },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "make_3",
      platform: "make",
      label: "BasicRouter + Mapper",
      appName: "builtin:BasicRouter",
      nativeType: "builtin:BasicRouter",
      role: "router",
      x: 456,
      y: 36,
      expression: makeExpr,
      retryPolicy: "Break Directive",
      errorHandlerTarget: "make_err",
      config: { mapper: { phone: makeExpr }, routeA: "amountUsd < 100", routeB: "amountUsd >= 100 -> HITL" },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "make_4",
      platform: "make",
      label: "Human Wait Module",
      appName: "webhooks:CallbackGate",
      nativeType: "hitl:ApprovalHold",
      role: "hitl_gate",
      x: 672,
      y: 36,
      retryPolicy: "Operator Sign-off",
      config: { thresholdUsd: params.thresholdUsd },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "make_5",
      platform: "make",
      label: params.secondaryAppLabel,
      appName: "http:ActionSendData",
      nativeType: "http:ActionSendData",
      role: "action",
      x: 888,
      y: 36,
      retryPolicy: "Break 3x Backoff",
      errorHandlerTarget: "make_err",
      config: { url: "/api/webhook-echo", method: "POST", serializeUrl: false },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "make_err",
      platform: "make",
      label: "Break Handler + Repair",
      appName: "error:BreakDirective",
      nativeType: "builtin:BreakDirective",
      role: "error_handler",
      x: 564,
      y: 176,
      retryPolicy: "Store Incomplete Exec",
      config: { attempts: 3, intervalMinutes: 1, repairAgent: true },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
  ];

  const makeEdges: VisualEdgeSpec[] = [
    { id: "me1", from: "make_1", to: "make_2", kind: "primary" },
    { id: "me2", from: "make_2", to: "make_3", kind: "primary" },
    { id: "me3", from: "make_3", to: "make_4", label: "Filter Match", kind: "primary" },
    { id: "me4", from: "make_4", to: "make_5", label: "Resumed", kind: "hitl" },
    { id: "me5", from: "make_2", to: "make_err", label: "Mapper Err", kind: "error" },
    { id: "me6", from: "make_5", to: "make_err", label: "Break 429", kind: "error" },
  ];

  const makeNativeJson: Record<string, unknown> = {
    name: `NodeWeaver Blueprint (${event.title})`,
    flow: makeNodes.slice(0, 2).map((n, idx) => ({
      id: idx + 1,
      module: n.nativeType,
      version: 1,
      parameters: n.config,
      mapper: n.config.mapper || {},
      metadata: { designer: { x: n.x, y: n.y } },
    })),
    router: {
      id: 3,
      module: "builtin:BasicRouter",
      routes: [
        { label: "HITL Hold Path", flow: [makeNodes[3], makeNodes[4]].map((m, i) => ({ id: i + 4, module: m.nativeType, parameters: m.config })) },
        { label: "Break Directive Error Route", flow: [{ id: 6, module: "builtin:BreakDirective", parameters: makeNodes[5].config }] },
      ],
    },
    metadata: { instant: true, version: 1, scenario: { roundtrips: 1, maxErrors: 3, autoCommit: true } },
  };

  // ── 3. Zapier Native Graph ──
  const zapExpr = params.brokenExpression
    ? "inputData.phone.replace(/[^0-9+]/g, '')"
    : "inputData.phone ? String(inputData.phone).replace(/[^0-9+]/g, '') : 'UNLISTED'";

  const zapNodes: VisualNodeSpec[] = [
    {
      id: "zap_1",
      platform: "zapier",
      label: params.sourceLabel,
      appName: "Webhooks by Zapier",
      nativeType: "trigger:webhooks.catch_hook",
      role: "trigger",
      x: 24,
      y: 36,
      retryPolicy: "Silent Dedupe",
      config: { eventSource: event.source },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "zap_2",
      platform: "zapier",
      label: "Filter by Zapier (Safety)",
      appName: "Filter by Zapier",
      nativeType: "filter:zapier.continue_only_if",
      role: "condition",
      x: 240,
      y: 36,
      retryPolicy: "Prompt Shield Check",
      config: { condition: "shield.passed == true" },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "zap_3",
      platform: "zapier",
      label: "Code by Zapier (Format)",
      appName: "Code by Zapier",
      nativeType: "action:code_by_zapier.run_javascript",
      role: "agent",
      x: 456,
      y: 36,
      expression: zapExpr,
      retryPolicy: "Self-Heal Enabled",
      errorHandlerTarget: "zap_err",
      config: { code: zapExpr },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "zap_4",
      platform: "zapier",
      label: "Paths by Zapier (HITL)",
      appName: "Paths by Zapier",
      nativeType: "paths:zapier.branching",
      role: "hitl_gate",
      x: 672,
      y: 36,
      expression: `amountUsd >= ${params.thresholdUsd}`,
      retryPolicy: "Wait for Webhook Reply",
      config: { pathA: "AutoFulfill", pathB: `HumanApprove >= $${params.thresholdUsd}` },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "zap_5",
      platform: "zapier",
      label: `${params.targetAppLabel}`,
      appName: "Zapier Action",
      nativeType: "action:crm.upsert_and_notify",
      role: "action",
      x: 888,
      y: 36,
      retryPolicy: "Autoreplay (5 attempts)",
      errorHandlerTarget: "zap_err",
      config: { autoreplay: true, target: params.targetAppLabel },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
    {
      id: "zap_err",
      platform: "zapier",
      label: "Autoreplay + Manager",
      appName: "Zapier Manager",
      nativeType: "trigger:zapier_manager.zap_error",
      role: "error_handler",
      x: 564,
      y: 176,
      retryPolicy: "Auto-Heal Code Step",
      config: { notifyChannel: "#ops-errors", dlqStore: true },
      status: "idle",
      latencyMs: 0,
      attempts: 0,
    },
  ];

  const zapEdges: VisualEdgeSpec[] = [
    { id: "ze1", from: "zap_1", to: "zap_2", kind: "primary" },
    { id: "ze2", from: "zap_2", to: "zap_3", kind: "primary" },
    { id: "ze3", from: "zap_3", to: "zap_4", kind: "primary" },
    { id: "ze4", from: "zap_4", to: "zap_5", label: "Path Cleared", kind: "hitl" },
    { id: "ze5", from: "zap_3", to: "zap_err", label: "JS Fault", kind: "error" },
    { id: "ze6", from: "zap_5", to: "zap_err", label: "Autoreplay", kind: "error" },
  ];

  const zapNativeJson: Record<string, unknown> = {
    title: `NodeWeaver Zap — ${event.title}`,
    status: "on",
    settings: { autoreplay: true, errorHandler: "Zapier Manager + NodeWeaver Repair" },
    steps: zapNodes.map((n, index) => ({
      step_number: index + 1,
      id: n.id,
      app: n.appName,
      action: n.nativeType,
      title: n.label,
      input_params: n.config,
    })),
  };

  return {
    n8n: {
      platform: "n8n",
      workflowName: `n8n · ${event.title}`,
      triggerDescription:
        event.faults.simulateRateLimit429 || event.faults.injectBrokenSchema
          ? `POST /webhook/${event.scenarioId} -> ErrorTrigger`
          : `POST /webhook/${event.scenarioId} -> Verified`,
      schemaValid: true,
      nodes: n8nNodes,
      edges: n8nEdges,
      nativeJson: n8nNativeJson,
    },
    make: {
      platform: "make",
      workflowName: `Make.com · ${event.title}`,
      triggerDescription: `gateway:CustomWebHook -> BasicRouter -> Break`,
      schemaValid: true,
      nodes: makeNodes,
      edges: makeEdges,
      nativeJson: makeNativeJson,
    },
    zapier: {
      platform: "zapier",
      workflowName: `Zapier · ${event.title}`,
      triggerDescription: `CatchHook -> Filter -> Code -> Paths (Autoreplay)`,
      schemaValid: true,
      nodes: zapNodes,
      edges: zapEdges,
      nativeJson: zapNativeJson,
    },
  };
}
