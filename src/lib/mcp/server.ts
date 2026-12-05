import { appendAuditEntry, ensureSeededState, executePipelineRun, getStateSnapshot } from "../store";
import { SAMPLE_SCENARIOS } from "../scenarios";

export interface McpToolDefinition {
  name: string;
  description: string;
  requiredScope: string;
  requiresApprovalForMoney: boolean;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "list_clientops_runs",
    description: "List recent multi-engine ClientOps & Shopify agent execution runs",
    requiredScope: "read:runs",
    requiresApprovalForMoney: false,
    inputSchema: { type: "object", properties: { limit: { type: "number" } } },
  },
  {
    name: "triage_and_dispatch_event",
    description: "Run 5-stage Shield + Evidence Triage + n8n/Make/Zapier dispatcher on an event",
    requiredScope: "dispatch:automation",
    requiresApprovalForMoney: false,
    inputSchema: {
      type: "object",
      properties: { scenarioIndex: { type: "number" } },
      required: ["scenarioIndex"],
    },
  },
  {
    name: "execute_high_value_refund",
    description: "Execute high-value Shopify/Stripe refund (>=$100) requiring explicit HITL approval token",
    requiredScope: "refund:execute",
    requiresApprovalForMoney: true,
    inputSchema: {
      type: "object",
      properties: {
        orderId: { type: "string" },
        amountUsd: { type: "number" },
        approvalToken: { type: "string" },
      },
      required: ["orderId", "amountUsd"],
    },
  },
  {
    name: "inspect_audit_ledger",
    description: "Read HMAC-chained immutable audit log entries across MCP & workflow dispatches",
    requiredScope: "read:audit",
    requiresApprovalForMoney: false,
    inputSchema: { type: "object", properties: {} },
  },
];

export async function handleMcpJsonRpc(
  body: {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  },
  grantedScopes: string[] = ["read:runs", "dispatch:automation", "read:audit"]
) {
  await ensureSeededState();
  const id = body.id ?? 1;

  if (body.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        serverInfo: { name: "relayflow-mcp-server", version: "1.0.0" },
        capabilities: { tools: {} },
      },
    };
  }

  if (body.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: MCP_TOOLS.map((t) => ({
          name: t.name,
          description: `${t.description} [scope: ${t.requiredScope}]`,
          inputSchema: t.inputSchema,
        })),
      },
    };
  }

  if (body.method === "tools/call") {
    const toolName = String(body.params?.name || "");
    const args = (body.params?.arguments || {}) as Record<string, unknown>;
    const tool = MCP_TOOLS.find((t) => t.name === toolName);

    if (!tool) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
      };
    }

    if (!grantedScopes.includes(tool.requiredScope)) {
      appendAuditEntry({
        actor: "MCP Client",
        action: `mcp.denied.${tool.name}`,
        scope: tool.requiredScope,
        runId: "mcp",
        status: "blocked",
        detail: `Scope "${tool.requiredScope}" missing from caller scopes [${grantedScopes.join(", ")}]`,
      });
      return {
        jsonrpc: "2.0",
        id,
        error: {
          code: 403,
          message: `Permission denied: missing required MCP scope "${tool.requiredScope}"`,
        },
      };
    }

    if (tool.name === "list_clientops_runs") {
      const snap = getStateSnapshot();
      appendAuditEntry({
        actor: "MCP Client",
        action: "mcp.list_clientops_runs",
        scope: tool.requiredScope,
        runId: "mcp",
        status: "allowed",
        detail: `Returned ${snap.runs.length} runs`,
      });
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                snap.runs.slice(0, Number(args.limit || 5)).map((r) => ({
                  runId: r.runId,
                  scenarioId: r.scenarioId,
                  status: r.status,
                  amountUsd: r.event.amountUsd,
                })),
                null,
                2
              ),
            },
          ],
        },
      };
    }

    if (tool.name === "triage_and_dispatch_event") {
      const idx = Number(args.scenarioIndex ?? 0);
      const scenario = SAMPLE_SCENARIOS[idx] || SAMPLE_SCENARIOS[0];
      const run = await executePipelineRun(scenario, { allowRemoteLlm: false });
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  runId: run.runId,
                  status: run.status,
                  category: run.triage.category,
                  engines: run.dispatches.map((d) => ({
                    platform: d.platform,
                    status: d.status,
                    httpStatus: d.httpStatus,
                  })),
                },
                null,
                2
              ),
            },
          ],
        },
      };
    }

    if (tool.name === "execute_high_value_refund") {
      const token = String(args.approvalToken || "");
      if (!token.startsWith("hitl_approved_")) {
        appendAuditEntry({
          actor: "MCP Client",
          action: "mcp.refund_blocked_missing_hitl",
          scope: tool.requiredScope,
          runId: "mcp",
          status: "paused",
          detail: "Refund blocked without valid HITL approvalToken",
        });
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: 412,
            message: "HITL Guardrail: high-value refund requires valid approvalToken",
          },
        };
      }
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: `Refund approved for order ${args.orderId} ($${args.amountUsd})`,
            },
          ],
        },
      };
    }

    if (tool.name === "inspect_audit_ledger") {
      const snap = getStateSnapshot();
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(snap.auditLog.slice(0, 10), null, 2),
            },
          ],
        },
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32600, message: "Unsupported JSON-RPC method" },
  };
}
