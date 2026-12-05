import { z } from "zod";
import type {
  AutomationPlatform,
  IncomingEventPayload,
  PolicyTriageDecision,
  ShieldAssessment,
} from "../types";

export const N8nWorkflowSchema = z.object({
  name: z.string().min(1),
  active: z.boolean(),
  nodes: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        type: z.string().min(1),
        typeVersion: z.number().min(1),
        position: z.tuple([z.number(), z.number()]),
        parameters: z.record(z.unknown()),
      })
    )
    .min(4),
  connections: z.record(z.unknown()),
  settings: z.object({
    executionOrder: z.string(),
    errorWorkflow: z.string().optional(),
  }),
});

export const MakeBlueprintSchema = z.object({
  name: z.string().min(1),
  flow: z
    .array(
      z.object({
        id: z.number().int().positive(),
        module: z.string().min(1),
        version: z.number().int().positive(),
        parameters: z.record(z.unknown()),
        mapper: z.record(z.unknown()),
        metadata: z.object({
          designer: z.object({ x: z.number(), y: z.number() }),
        }),
        routes: z.array(z.unknown()).optional(),
      })
    )
    .min(3),
  metadata: z.object({
    version: z.literal(1),
    scenario: z.object({
      roundtrips: z.number().int().positive(),
      maxErrors: z.number().int().positive(),
      autoCommit: z.boolean(),
    }),
  }),
});

export const ZapierBlueprintSchema = z.object({
  schemaVersion: z.literal("zapier-spec-v1"),
  title: z.string().min(1),
  status: z.enum(["on", "paused_for_hitl", "blocked"]),
  trigger: z.object({
    app: z.literal("Webhooks by Zapier"),
    event: z.literal("catch_hook"),
    webhookPath: z.string(),
  }),
  steps: z
    .array(
      z.object({
        position: z.number().int().positive(),
        app: z.string().min(1),
        action: z.string().min(1),
        params: z.record(z.unknown()),
      })
    )
    .min(3),
});

export interface CompiledEngineArtifact {
  platform: AutomationPlatform;
  workflowName: string;
  schemaValid: boolean;
  validationErrors: string[];
  nodeCount: number;
  artifactJson: Record<string, unknown>;
}

export function compileN8nWorkflow(
  event: IncomingEventPayload,
  shield: ShieldAssessment,
  triage: PolicyTriageDecision
): CompiledEngineArtifact {
  const workflowName = `RelayFlow - ${event.scenarioId} (n8n v1)`;
  const artifact = {
    name: workflowName,
    active: shield.passed && triage.severity !== "critical",
    nodes: [
      {
        id: "webhook-ingress",
        name: "Webhook Trigger",
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [220, 260] as [number, number],
        parameters: {
          httpMethod: "POST",
          path: `relayflow/${event.scenarioId}`,
          responseMode: "responseNode",
        },
      },
      {
        id: "shield-code",
        name: "Prompt Shield & PII Redactor",
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [460, 260] as [number, number],
        parameters: {
          mode: "runOnceForEachItem",
          jsCode: `// SHA-256=${shield.payloadHash}\nreturn [{ json: { riskScore: ${shield.riskScore}, passed: ${shield.passed}, maskedFields: ${JSON.stringify(shield.piiFieldsMasked)} } }];`,
        },
      },
      {
        id: "ai-triage-agent",
        name: "AI Policy & Evidence Agent",
        type: "@n8n/n8n-nodes-langchain.agent",
        typeVersion: 1.7,
        position: [720, 260] as [number, number],
        parameters: {
          promptType: "define",
          text: `=${shield.redactedText.slice(0, 240)}`,
          options: {
            systemMessage: `Category=${triage.category}; Require verbatim source evidence quotes; ModelProvider=${triage.provider}`,
          },
        },
      },
      {
        id: "hitl-gate-if",
        name: "HITL Financial Guardrail",
        type: "n8n-nodes-base.if",
        typeVersion: 2.2,
        position: [980, 260] as [number, number],
        parameters: {
          conditions: {
            number: [
              {
                value1: "={{ $json.amountUsd }}",
                operation: "largerEqual",
                value2: 100,
              },
            ],
          },
        },
      },
      {
        id: "downstream-http",
        name: "Dispatch ClientOps Action",
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [1240, 180] as [number, number],
        parameters: {
          method: "POST",
          url: `={{ $env.RELAYFLOW_BASE_URL || '' }}/api/webhooks/sink/n8n`,
          sendBody: true,
          specifyBody: "json",
          jsonBody: JSON.stringify({
            orderId: event.orderId || event.id,
            category: triage.category,
            recommendedAction: triage.recommendedAction,
          }),
        },
      },
      {
        id: "slack-escalation",
        name: "Ops HITL Slack Queue",
        type: "n8n-nodes-base.slack",
        typeVersion: 2.3,
        position: [1240, 360] as [number, number],
        parameters: {
          channel: "#ops-hitl-approvals",
          text: `Approval needed for ${event.customerName} ($${event.amountUsd.toFixed(2)}) - ${triage.category}`,
        },
      },
      {
        id: "dlq-error-trigger",
        name: "Error Trigger (DLQ Capture)",
        type: "n8n-nodes-base.errorTrigger",
        typeVersion: 1,
        position: [980, 480] as [number, number],
        parameters: {},
      },
    ],
    connections: {
      "Webhook Trigger": {
        main: [[{ node: "Prompt Shield & PII Redactor", type: "main", index: 0 }]],
      },
      "Prompt Shield & PII Redactor": {
        main: [[{ node: "AI Policy & Evidence Agent", type: "main", index: 0 }]],
      },
      "AI Policy & Evidence Agent": {
        main: [[{ node: "HITL Financial Guardrail", type: "main", index: 0 }]],
      },
      "HITL Financial Guardrail": {
        main: [
          [{ node: "Ops HITL Slack Queue", type: "main", index: 0 }],
          [{ node: "Dispatch ClientOps Action", type: "main", index: 0 }],
        ],
      },
    },
    settings: {
      executionOrder: "v1",
      errorWorkflow: "dlq-error-trigger",
    },
  };

  const parsed = N8nWorkflowSchema.safeParse(artifact);
  return {
    platform: "n8n",
    workflowName,
    schemaValid: parsed.success,
    validationErrors: parsed.success ? [] : parsed.error.issues.map((i) => i.message),
    nodeCount: artifact.nodes.length,
    artifactJson: artifact,
  };
}

export function compileMakeBlueprint(
  event: IncomingEventPayload,
  shield: ShieldAssessment,
  triage: PolicyTriageDecision
): CompiledEngineArtifact {
  const workflowName = `RelayFlow - ${event.scenarioId} (Make.com Blueprint)`;
  const artifact = {
    name: workflowName,
    flow: [
      {
        id: 1,
        module: "gateway:CustomWebHook",
        version: 1,
        parameters: { hook: `relayflow_${event.scenarioId}` },
        mapper: { eventId: event.id, source: event.source },
        metadata: { designer: { x: 0, y: 0 } },
      },
      {
        id: 2,
        module: "http:ActionSendData",
        version: 3,
        parameters: { handleErrors: true },
        mapper: {
          url: "/api/mcp",
          method: "POST",
          bodyType: "raw",
          contentType: "application/json",
          data: JSON.stringify({
            method: "tools/call",
            tool: "verify_policy_evidence",
            payloadHash: shield.payloadHash,
          }),
        },
        metadata: { designer: { x: 300, y: 0 } },
      },
      {
        id: 3,
        module: "builtin:BasicRouter",
        version: 1,
        parameters: {},
        mapper: {},
        metadata: { designer: { x: 600, y: 0 } },
        routes: [
          {
            flow: [
              {
                id: 4,
                module: "http:ActionSendData",
                version: 3,
                parameters: {},
                mapper: {
                  url: "/api/webhooks/sink/make",
                  action: triage.recommendedAction,
                  amountUsd: event.amountUsd,
                },
                metadata: { designer: { x: 900, y: -120 } },
              },
              {
                id: 5,
                module: "builtin:Break",
                version: 1,
                parameters: {
                  retryAttempts: 3,
                  intervalSeconds: 30,
                  storeIncompleteExecution: true,
                },
                mapper: {
                  dlqReason: "Downstream API error captured in Make Break DLQ",
                },
                metadata: { designer: { x: 900, y: 120 } },
              },
            ],
          },
        ],
      },
    ],
    metadata: {
      version: 1 as const,
      scenario: {
        roundtrips: 1,
        maxErrors: 3,
        autoCommit: true,
      },
    },
  };

  const parsed = MakeBlueprintSchema.safeParse(artifact);
  return {
    platform: "make",
    workflowName,
    schemaValid: parsed.success,
    validationErrors: parsed.success ? [] : parsed.error.issues.map((i) => i.message),
    nodeCount: 5,
    artifactJson: artifact,
  };
}

export function compileZapierSpec(
  event: IncomingEventPayload,
  shield: ShieldAssessment,
  triage: PolicyTriageDecision
): CompiledEngineArtifact {
  const workflowName = `RelayFlow - ${event.scenarioId} (Zapier Zap)`;
  const status: "on" | "paused_for_hitl" | "blocked" = !shield.passed
    ? "blocked"
    : event.amountUsd >= 100
      ? "paused_for_hitl"
      : "on";

  const artifact = {
    schemaVersion: "zapier-spec-v1" as const,
    title: workflowName,
    status,
    trigger: {
      app: "Webhooks by Zapier" as const,
      event: "catch_hook" as const,
      webhookPath: `/api/webhooks/sink/zapier?scenario=${event.scenarioId}`,
    },
    steps: [
      {
        position: 2,
        app: "Filter by Zapier",
        action: "continue_if",
        params: {
          field: "shield_passed",
          condition: "BOOLEAN_TRUE",
          value: String(shield.passed),
        },
      },
      {
        position: 3,
        app: "Formatter by Zapier",
        action: "utilities.extract_pattern",
        params: {
          category: triage.category,
          evidenceCount: triage.evidenceQuotes.length,
        },
      },
      {
        position: 4,
        app: "Paths by Zapier",
        action: "branch_on_threshold",
        params: {
          branchA: "amountUsd < 100 -> Auto Dispatch HubSpot + Slack",
          branchB: "amountUsd >= 100 -> Pause in HITL Approval Queue",
        },
      },
      {
        position: 5,
        app: "HubSpot / Webhooks by Zapier",
        action: "custom_post_request",
        params: {
          endpoint: "/api/webhooks/sink/zapier",
          contactEmail: event.customerEmail,
          recommendedAction: triage.recommendedAction,
        },
      },
    ],
  };

  const parsed = ZapierBlueprintSchema.safeParse(artifact);
  return {
    platform: "zapier",
    workflowName,
    schemaValid: parsed.success,
    validationErrors: parsed.success ? [] : parsed.error.issues.map((i) => i.message),
    nodeCount: artifact.steps.length + 1,
    artifactJson: artifact,
  };
}
