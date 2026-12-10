import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET as pipelineGetRoute } from "../src/app/api/pipeline/route";
import { hasDatabaseUrl } from "../src/db";
import { decideHitlRun, executePipelineRun } from "../src/lib/store";
import { runAutonomousAgentsAndEngines } from "../src/lib/agents/orchestrator";
import { synthesizeNodeRepair } from "../src/lib/agents/repair";
import { runShieldAgent } from "../src/lib/agents/shield";
import { engineGraphToWorkflowBlueprint } from "../src/lib/engines/blueprint-adapter";
import { evaluatePlatformExpression } from "../src/lib/engines/expression-eval";
import { compileTriEngineBlueprints } from "../src/lib/engines/tri-engine-compiler";
import { runEvalBenchmarkSuite } from "../src/lib/evals/suite";
import { signAuditRecord, verifyAuditRecord, verifyNodeExecutionProof } from "../src/lib/hmac";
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

    const zapPatch = synthesizeNodeRepair("zapier", "schema_null_ref");
    const zapEval = evaluatePlatformExpression(zapPatch.after, {
      customer: { name: "Elena Vargas" },
    });
    expect(zapEval.ok).toBe(true);
    expect(zapEval.value).toBe("UNLISTED");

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

  it("executes healthy default scenario across all 3 engines with verified SHA-256 proofs and ReactFlow blueprint", async () => {
    const cleanRun = await runAutonomousAgentsAndEngines({
      runId: "test_clean",
      event: PROBLEM_SCENARIOS[0],
      baseUrl: "http://127.0.0.1:3005",
    });
    expect(cleanRun.hitl.status).toBe("not_needed");
    expect(cleanRun.triage.category).toBe("autonomous_order_sync");
    expect(cleanRun.triage.summary).not.toContain("429 throttle");
    expect(cleanRun.failedNodesForDlq).toHaveLength(0);
    for (const p of ["n8n", "make", "zapier"] as const) {
      const g = cleanRun.graphs[p];
      expect(g.nodes.slice(0, 5).every((n) => n.status === "succeeded")).toBe(true);
      expect(g.nodes[0].proof).toBeDefined();
      expect(g.nodes[4].proof).toBeDefined();
      const verified = verifyNodeExecutionProof(
        g.nodes[4].proof!,
        g.nodes[4].inputPreview,
        g.nodes[4].outputPreview
      );
      expect(verified.valid).toBe(true);

      const bp = engineGraphToWorkflowBlueprint(g);
      expect(bp.nodes).toHaveLength(6);
      expect(bp.edges.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("passes 100% of 8 benchmark eval cases", async () => {
    const report = await runEvalBenchmarkSuite();
    expect(report.failed).toBe(0);
    expect(report.passRate).toBe(100);
  });

  it("supports offline Vitest fallback when DATABASE_URL is absent while keeping SQL schema typed", async () => {
    const prevUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "";
    expect(hasDatabaseUrl()).toBe(false);
    const req = new NextRequest("http://127.0.0.1:3005/api/pipeline");
    const res = await pipelineGetRoute(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { runs?: unknown[]; scenarios?: unknown[] };
    expect(Array.isArray(json.runs)).toBe(true);
    expect(Array.isArray(json.scenarios)).toBe(true);
    if (prevUrl !== undefined) process.env.DATABASE_URL = prevUrl;
    else delete process.env.DATABASE_URL;
  });

  it("re-signs policy gate proof cryptographically after HITL approval", async () => {
    const prevUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "";
    const run = await executePipelineRun(PROBLEM_SCENARIOS[1], "http://127.0.0.1:3005");
    expect(run.status).toBe("pending_approval");
    const updated = await decideHitlRun({
      runId: run.runId,
      decision: "approve",
      actor: "Maya Patel",
      baseUrl: "http://127.0.0.1:3005",
    });
    expect(updated?.status).toBe("completed");
    const gateNode = updated!.graphs.n8n.nodes[3];
    const verified = verifyNodeExecutionProof(
      gateNode.proof!,
      gateNode.inputPreview,
      gateNode.outputPreview
    );
    expect(verified.valid).toBe(true);
    if (prevUrl !== undefined) process.env.DATABASE_URL = prevUrl;
    else delete process.env.DATABASE_URL;
  });
});
