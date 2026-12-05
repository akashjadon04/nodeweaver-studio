export type AutomationPlatform = "n8n" | "make" | "zapier";

export type ScenarioId =
  | "shopify-refund-guard"
  | "typeform-lead-enrichment"
  | "stripe-dunning-recovery"
  | "zendesk-injection-defense"
  | "vip-churn-escalation";

export type RunStatus =
  | "completed"
  | "pending_approval"
  | "blocked_by_shield"
  | "dlq_captured"
  | "rejected";

export interface IncomingEventPayload {
  id: string;
  scenarioId: ScenarioId;
  source: string;
  customerEmail: string;
  customerName: string;
  company?: string;
  orderId?: string;
  amountUsd: number;
  subject: string;
  body: string;
  metadata?: Record<string, string | number | boolean>;
  simulateDownstreamFailure?: boolean;
  targetPlatforms: AutomationPlatform[];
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
    | "refund_eligible"
    | "high_value_approval"
    | "qualified_b2b_lead"
    | "payment_dunning"
    | "security_injection_blocked"
    | "sla_escalation";
  severity: "low" | "medium" | "high" | "critical";
  recommendedAction: string;
  summary: string;
  confidence: number;
  draftCustomerReply: string;
  evidenceQuotes: EvidenceQuote[];
  hallucinationGuardPassed: boolean;
  provider: string;
  mode: "live_llm" | "policy_grounding_fallback";
  durationMs: number;
}

export interface ModelRouteTrace {
  tier: "fast_economy" | "reasoning_verified" | "shield_shortcircuit";
  selectedModel: string;
  estimatedCostUsd: number;
  spendLimitUsd: number;
  withinBudget: boolean;
  stepsUsed: number;
  maxSteps: number;
}

export interface EngineDispatchResult {
  platform: AutomationPlatform;
  workflowName: string;
  schemaValid: boolean;
  nodeCount: number;
  webhookTarget: string;
  status: "succeeded" | "skipped_hitl" | "blocked" | "dlq_failed";
  httpStatus: number;
  latencyMs: number;
  responsePreview: string;
  executedSteps: Array<{
    stepId: string;
    name: string;
    nodeType: string;
    status: "ok" | "skipped" | "error";
    detail: string;
  }>;
  artifactJson: Record<string, unknown>;
}

export interface HitlApprovalGate {
  required: boolean;
  reason: string;
  state: "not_required" | "pending" | "approved" | "rejected";
  policyRule: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  scope: string;
  runId: string;
  status: "allowed" | "paused" | "blocked" | "error";
  detail: string;
  hmacSignature: string;
  prevHash: string;
}

export interface DlqEntry {
  id: string;
  runId: string;
  platform: AutomationPlatform;
  errorCode: number;
  errorMessage: string;
  failedStep: string;
  payloadSnapshot: IncomingEventPayload;
  createdAt: string;
  replayedAt?: string;
  status: "open" | "replayed_ok";
}

export interface PipelineRunRecord {
  runId: string;
  createdAt: string;
  scenarioId: ScenarioId;
  status: RunStatus;
  event: IncomingEventPayload;
  shield: ShieldAssessment;
  triage: PolicyTriageDecision;
  modelRoute: ModelRouteTrace;
  hitl: HitlApprovalGate;
  dispatches: EngineDispatchResult[];
  totalDurationMs: number;
}

export interface EvalCaseResult {
  id: string;
  name: string;
  category: "shield" | "grounding" | "hitl" | "compiler" | "resilience" | "mcp";
  passed: boolean;
  expected: string;
  actual: string;
  durationMs: number;
}
