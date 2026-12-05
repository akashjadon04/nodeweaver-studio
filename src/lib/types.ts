export type AutomationPlatform = "n8n" | "make" | "zapier";

export type ScenarioId =
  | "vip-order-intake"
  | "flash-sale-429-oversell"
  | "duplicate-stripe-fx-hitl"
  | "schema-crash-self-heal"
  | "prompt-injection-guard"
  | "custom-prompt";

export type NodeLifecycleStatus =
  | "idle"
  | "running"
  | "succeeded"
  | "retrying"
  | "repaired"
  | "paused_hitl"
  | "error_caught"
  | "blocked"
  | "skipped";

export type RunStatus =
  | "completed"
  | "completed_after_heal"
  | "pending_approval"
  | "blocked_by_shield"
  | "dlq_captured"
  | "rejected";

export interface FaultInjectionConfig {
  simulateRateLimit429: boolean;
  injectBrokenSchema: boolean;
  forceHitlPause: boolean;
  autoSelfHeal: boolean;
  externalWebhookUrl?: string;
}

export interface IncomingEventPayload {
  id: string;
  scenarioId: ScenarioId;
  title: string;
  problemStatement: string;
  source: string;
  customerEmail: string;
  customerName: string;
  company?: string;
  orderId?: string;
  amountUsd: number;
  subject: string;
  body: string;
  customPrompt?: string;
  rawWebhookJson?: Record<string, unknown>;
  metadata?: Record<string, string | number | boolean>;
  faults: FaultInjectionConfig;
  targetPlatforms: AutomationPlatform[];
}

export interface NodeExecutionProof {
  proofId: string;
  timestampIso: string;
  runtimeEngine: "http-fetch" | "node:vm" | "hmac-policy" | "shield-scanner";
  endpointOrRuntime: string;
  httpStatus?: number;
  measuredLatencyMs: number;
  vmExpressionExecuted?: string;
  requestSha256: string;
  responseSha256: string;
  hmacDigest: string;
  reproduceCurl?: string;
}

export interface VisualNodeSpec {
  id: string;
  platform: AutomationPlatform;
  label: string;
  appName: string;
  nativeType: string;
  role: "trigger" | "agent" | "router" | "condition" | "action" | "error_handler" | "hitl_gate";
  x: number;
  y: number;
  expression?: string;
  repairedExpression?: string;
  retryPolicy?: string;
  errorHandlerTarget?: string;
  config: Record<string, unknown>;
  status: NodeLifecycleStatus;
  latencyMs: number;
  attempts: number;
  inputPreview?: Record<string, unknown>;
  outputPreview?: Record<string, unknown>;
  errorMessage?: string;
  proof?: NodeExecutionProof;
  patchDiff?: {
    before: string;
    after: string;
    reason: string;
  };
}

export interface VisualEdgeSpec {
  id: string;
  from: string;
  to: string;
  label?: string;
  kind: "primary" | "hitl" | "error" | "heal";
  active?: boolean;
}

export interface EngineBlueprintGraph {
  platform: AutomationPlatform;
  workflowName: string;
  triggerDescription: string;
  schemaValid: boolean;
  nodes: VisualNodeSpec[];
  edges: VisualEdgeSpec[];
  nativeJson: Record<string, unknown>;
  webhookDispatch?: {
    targetUrl: string;
    httpStatus: number;
    latencyMs: number;
    responseSnippet: string;
  };
}

export interface VisibleAgentStep {
  agentId: "shield" | "architect" | "repair" | "governance";
  agentName: string;
  roleTitle: string;
  status: "passed" | "repaired" | "paused" | "blocked";
  durationMs: number;
  reasoning: string;
  toolCalls: Array<{
    tool: string;
    input: string;
    output: string;
  }>;
  evidenceQuotes: Array<{
    claim: string;
    quote: string;
    verifiedInSource: boolean;
  }>;
}

export interface ShieldAssessment {
  passed: boolean;
  riskScore: number;
  threatsDetected: string[];
  redactedText: string;
  piiFieldsMasked: string[];
  payloadHash: string;
  durationMs: number;
}

export interface EvidenceQuote {
  claim: string;
  quote: string;
  verifiedInSource: boolean;
}

export interface PolicyTriageDecision {
  category:
    | "autonomous_order_sync"
    | "rate_limit_recovery"
    | "high_value_approval"
    | "schema_self_healed"
    | "security_injection_blocked"
    | "custom_orchestration";
  severity: "low" | "medium" | "high" | "critical";
  recommendedAction: string;
  summary: string;
  confidence: number;
  draftCustomerReply: string;
  evidenceQuotes: EvidenceQuote[];
  hallucinationGuardPassed: boolean;
  provider: string;
  mode: "live_llm" | "policy_grounding_engine";
  durationMs: number;
}

export interface HitlApprovalGate {
  required: boolean;
  reason: string;
  thresholdUsd: number;
  amountUsd: number;
  status: "not_needed" | "pending" | "approved" | "rejected";
  decidedBy?: string;
  decidedAt?: string;
  editedAmountUsd?: number;
  operatorNote?: string;
}

export interface DeadLetterEntry {
  id: string;
  runId: string;
  platform: AutomationPlatform;
  failedNodeId: string;
  failedNodeName: string;
  errorType: "429_rate_limit" | "schema_null_ref" | "503_upstream";
  errorMessage: string;
  repairedByAgent: boolean;
  patchDiff?: {
    before: string;
    after: string;
    reason: string;
  };
  payload: IncomingEventPayload;
  retryCount: number;
  createdAt: string;
  status: "open" | "healed_and_replayed" | "replayed" | "discarded";
}

export interface AuditLedgerEntry {
  id: string;
  timestamp: string;
  runId: string;
  actor: string;
  action: string;
  platformScope: string;
  payloadHash: string;
  prevHash: string;
  hmacSignature: string;
}

export interface PipelineRunRecord {
  runId: string;
  createdAt: string;
  event: IncomingEventPayload;
  status: RunStatus;
  shield: ShieldAssessment;
  triage: PolicyTriageDecision;
  hitl: HitlApprovalGate;
  agents: VisibleAgentStep[];
  graphs: Record<AutomationPlatform, EngineBlueprintGraph>;
  repairedNodesCount: number;
  totalDurationMs: number;
}

export interface EvalCaseResult {
  id: string;
  name: string;
  category:
    | "prompt_injection"
    | "hitl_threshold"
    | "self_heal_repair"
    | "schema_fidelity"
    | "expression_eval"
    | "mcp_rbac"
    | "hmac_integrity";
  passed: boolean;
  expected: string;
  actual: string;
  latencyMs: number;
}

export interface EvalSuiteReport {
  timestamp: string;
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  results: EvalCaseResult[];
}
