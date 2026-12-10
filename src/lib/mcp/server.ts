import { runShieldAgent } from "@/lib/agents/shield";
import { synthesizeNodeRepair } from "@/lib/agents/repair";
import { verifyAuditRecord } from "@/lib/hmac";
import { PROBLEM_SCENARIOS } from "@/lib/scenarios";
import {
  decideHitlRun,
  ensureSeededState,
  executePipelineRun,
  getStateSnapshot,
} from "@/lib/store";

const TOOL_CATALOG = [
  {
    name: "list_runs",
    requiredScope: "read:runs",
    description: "List recent tri-engine automation executions, node statuses, and HITL state.",
  },
  {
    name: "run_tri_engine_automation",
    requiredScope: "dispatch:automation",
    description: "Compile and run a scenario across n8n, Make.com, and Zapier with Repair & Shield agents.",
  },
  {
    name: "repair_node_expression",
    requiredScope: "dispatch:automation",
    description: "Invoke the Self-Healing Repair Agent to patch a failing n8n/Make/Zapier node.",
  },
  {
    name: "verify_audit_chain",
    requiredScope: "read:audit",
    description: "Verify cryptographic SHA-256 HMAC integrity across the entire execution ledger.",
  },
  {
    name: "approve_hitl_payout",
    requiredScope: "approve:hitl",
    description: "Guarded financial tool requiring explicit 'approve:hitl' operator scope.",
  },
];

export async function handleMcpJsonRpc(
  req: { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> },
  callerScopes: string[] = ["read:runs", "dispatch:automation", "read:audit"],
  user?: { id: string; name: string; email: string }
) {
  await ensureSeededState("http://127.0.0.1:3005", user);
  const id = req.id ?? 1;

  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        serverInfo: { name: "nodeweaver-studio-mcp", version: "2.0.0" },
        capabilities: { tools: {} },
      },
    };
  }

  if (req.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: TOOL_CATALOG.map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: { type: "object", properties: {} },
          annotations: { requiredScope: t.requiredScope },
        })),
      },
    };
  }

  if (req.method === "tools/call") {
    const toolName = String(req.params?.name || "");
    const args = (req.params?.arguments || {}) as Record<string, unknown>;
    const tool = TOOL_CATALOG.find((t) => t.name === toolName);
    if (!tool) {
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown MCP tool: ${toolName}` } };
    }
    if (!callerScopes.includes(tool.requiredScope) && !callerScopes.includes("*")) {
      return {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32003,
          message: `Scope Denied: '${toolName}' requires scope '${tool.requiredScope}'. Caller holds [${callerScopes.join(", ")}].`,
        },
      };
    }

    const snap = await getStateSnapshot(user?.id);
    if (toolName === "list_runs") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                snap.runs.slice(0, 6).map((r) => ({
                  runId: r.runId,
                  scenario: r.event.title,
                  status: r.status,
                  repairedNodesCount: r.repairedNodesCount,
                  hitlStatus: r.hitl.status,
                })),
                null,
                2
              ),
            },
          ],
        },
      };
    }

    if (toolName === "run_tri_engine_automation") {
      const idx = Number(args.scenarioIndex ?? 0);
      const base = PROBLEM_SCENARIOS[idx] || PROBLEM_SCENARIOS[0];
      const shield = runShieldAgent(base);
      const run = await executePipelineRun(base, "http://127.0.0.1:3005", undefined, user?.id);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                { runId: run.runId, status: run.status, shieldPassed: shield.passed, repairedNodes: run.repairedNodesCount },
                null,
                2
              ),
            },
          ],
        },
      };
    }

    if (toolName === "repair_node_expression") {
      const platform = (args.platform as "n8n" | "make" | "zapier") || "n8n";
      const patch = synthesizeNodeRepair(platform, "schema_null_ref", String(args.expression || ""));
      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(patch, null, 2) }] },
      };
    }

    if (toolName === "verify_audit_chain") {
      const valid = snap.auditLog.every((entry) =>
        verifyAuditRecord(
          {
            id: entry.id,
            timestamp: entry.timestamp,
            runId: entry.runId,
            actor: entry.actor,
            action: entry.action,
            platformScope: entry.platformScope,
            payloadHash: entry.payloadHash,
          },
          entry.prevHash,
          entry.hmacSignature
        )
      );
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify({ entriesVerified: snap.auditLog.length, cryptographicIntegrity: valid }, null, 2),
            },
          ],
        },
      };
    }

    if (toolName === "approve_hitl_payout") {
      const runId = String(args.runId || "");
      const decided = await decideHitlRun({
        runId,
        decision: "approve",
        actor: user?.name || "MCP Scoped Approver",
        baseUrl: "http://127.0.0.1:3005",
        userId: user?.id,
      });
      return {
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify({ approved: Boolean(decided), runId }, null, 2) }] },
      };
    }
  }

  return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unsupported method: ${req.method}` } };
}
