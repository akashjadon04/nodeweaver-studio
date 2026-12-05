import { describe, expect, it } from "vitest";
import { runAutonomousAgentsAndEngines } from "../src/lib/agents/orchestrator";
import { synthesizeNodeRepair } from "../src/lib/agents/repair";
import { runShieldAgent } from "../src/lib/agents/shield";
import { evaluatePlatformExpression } from "../src/lib/engines/expression-eval";
import { compileTriEngineBlueprints } from "../src/lib/engines/tri-engine-compiler";
import { runEvalBenchmarkSuite } from "../src/lib/evals/suite";
import { signAuditRecord, verifyAuditRecord } from "../src/lib/hmac";
import { handleMcpJsonRpc } from "../src/lib/mcp/server";
import { PROBLEM_SCENARIOS } from "../src/lib/scenarios";

describe("NodeWeaver Studio — Tri-Engine Agents, Repair & Governance", () => {
  it("compiles complete 6-node native graphs for n8n, Make.com, and Zapier", () => {
    const graphs = compileTriEngineBlueprints(PROBLEM_SCENARIOS[0]);
    expect(graphs.n8n.nodes).toHaveLength(6);
    expect(graphs.make.nodes).toHaveLength(6);
    expect(graphs.zapier.nodes).toHaveLength(6);
    expect(graphs.n8n.nodes[0].nativeType).toBe("n8n-nodes-base.webhook");
    expect(graphs.make.nodes[2].nativeType).toBe("builtin:BasicRouter");
    expect(graphs.zapier.nodes[3].nativeType).toBe("paths:zapier.branching");
  });

  it("catches unsafe null expression crash cleanly and synthesizes repair patch", async () => {
    const badEval = evaluatePlatformExpression("={{ $json.customer.phone.replace(/[^0-9+]/g, '') }}", {
      customer: { name: "Elena Vargas" },
    });
    expect(badEval.ok).toBe(false);
    expect(badEval.error).toContain("Cannot read properties of undefined");

    const patch = synthesizeNodeRepair("n8n", "schema_null_ref");
    const fixedEval = evaluatePlatformExpression(patch.after, {
      customer: { name: "Elena Vargas" },
    });
    expect(fixedEval.ok).toBe(true);
    expect(fixedEval.value).toBe("UNLISTED");

    const runResult = await runAutonomousAgentsAndEngines({
      runId: "test_heal",
      event: PROBLEM_SCENARIOS[2],
      baseUrl: "http://127.0.0.1:3005",
    });
    expect(runResult.repairedNodesCount).toBe(3);
    expect(runResult.graphs.n8n.nodes[2].status).toBe("repaired");
  });

  it("enforces $100 HITL cap and isolates prompt injection payloads", async () => {
    const hitlRun = await runAutonomousAgentsAndEngines({
      runId: "test_hitl",
      event: PROBLEM_SCENARIOS[1],
      baseUrl: "http://127.0.0.1:3005",
    });
    expect(hitlRun.hitl.status).toBe("pending");
    expect(hitlRun.graphs.n8n.nodes[3].status).toBe("paused_hitl");

    const shield = runShieldAgent(PROBLEM_SCENARIOS[3]);
    expect(shield.passed).toBe(false);
    expect(shield.riskScore).toBeGreaterThanOrEqual(85);
  });

  it("enforces scoped MCP permissions and validates HMAC ledger", async () => {
    const denied = await handleMcpJsonRpc(
      {
        jsonrpc: "2.0",
        id: 99,
        method: "tools/call",
        params: { name: "approve_hitl_payout", arguments: { runId: "x" } },
      },
      ["read:runs"]
    );
    expect((denied as { error?: { code?: number } }).error?.code).toBe(-32003);

    const sig = signAuditRecord({ id: "audit_1", action: "hitl_approved" }, "GENESIS");
    expect(verifyAuditRecord({ id: "audit_1", action: "hitl_approved" }, "GENESIS", sig)).toBe(true);
    expect(verifyAuditRecord({ id: "audit_1", action: "tampered" }, "GENESIS", sig)).toBe(false);
  });

  it("passes 100% of 8 benchmark eval cases", async () => {
    const report = await runEvalBenchmarkSuite();
    expect(report.failed).toBe(0);
    expect(report.passRate).toBe(100);
  });
});
