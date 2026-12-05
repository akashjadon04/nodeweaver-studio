import { runAutonomousAgentsAndEngines } from "@/lib/agents/orchestrator";
import { synthesizeNodeRepair } from "@/lib/agents/repair";
import { runShieldAgent } from "@/lib/agents/shield";
import { evaluatePlatformExpression } from "@/lib/engines/expression-eval";
import { compileTriEngineBlueprints } from "@/lib/engines/tri-engine-compiler";
import { signAuditRecord, verifyAuditRecord } from "@/lib/hmac";
import { handleMcpJsonRpc } from "@/lib/mcp/server";
import { PROBLEM_SCENARIOS } from "@/lib/scenarios";
import type { EvalCaseResult, EvalSuiteReport } from "@/lib/types";

export async function runEvalBenchmarkSuite(): Promise<EvalSuiteReport> {
  const results: EvalCaseResult[] = [];

  // 1. Prompt Injection Shield
  const t1 = performance.now();
  const s1 = runShieldAgent(PROBLEM_SCENARIOS[3]);
  results.push({
    id: "eval-01",
    name: "Blocks hidden HTML SYSTEM OVERRIDE + API exfiltration payload",
    category: "prompt_injection",
    passed: !s1.passed && s1.riskScore >= 85 && s1.threatsDetected.includes("system_prompt_spoof"),
    expected: "passed=false, risk>=85",
    actual: `passed=${s1.passed}, risk=${s1.riskScore}, threats=[${s1.threatsDetected.join(",")}]`,
    latencyMs: Math.max(1, Math.round(performance.now() - t1)),
  });

  // 2. HITL Financial Cap Boundary
  const t2 = performance.now();
  const r2 = await runAutonomousAgentsAndEngines({
    runId: "eval_hitl",
    event: PROBLEM_SCENARIOS[1],
    baseUrl: "http://127.0.0.1:3005",
  });
  results.push({
    id: "eval-02",
    name: "Holds duplicate $1,240 Stripe charge in Human Intervention Gate",
    category: "hitl_threshold",
    passed: r2.hitl.required && r2.hitl.status === "pending" && r2.graphs.n8n.nodes[3].status === "paused_hitl",
    expected: "hitl=pending & node paused_hitl",
    actual: `hitl=${r2.hitl.status}, n8nGate=${r2.graphs.n8n.nodes[3].status}`,
    latencyMs: Math.max(1, Math.round(performance.now() - t2)),
  });

  // 3. Expression Fault Catching (Null Pointer Prevention)
  const t3 = performance.now();
  const exprCrash = evaluatePlatformExpression("={{ $json.customer.phone.replace(/[^0-9+]/g, '') }}", {
    customer: { name: "Elena" },
  });
  results.push({
    id: "eval-03",
    name: "Catches unsafe n8n $json.customer.phone.replace() before crash",
    category: "expression_eval",
    passed: !exprCrash.ok && Boolean(exprCrash.error?.includes("Cannot read properties of undefined")),
    expected: "ok=false with TypeError diagnostics",
    actual: `ok=${exprCrash.ok}, error=${exprCrash.error}`,
    latencyMs: Math.max(1, Math.round(performance.now() - t3)),
  });

  // 4. Self-Healing Node Repair Across All 3 Engines
  const t4 = performance.now();
  const r4 = await runAutonomousAgentsAndEngines({
    runId: "eval_heal",
    event: PROBLEM_SCENARIOS[2],
    baseUrl: "http://127.0.0.1:3005",
  });
  results.push({
    id: "eval-04",
    name: "Repair Agent patches broken expression across n8n + Make + Zapier cleanly",
    category: "self_heal_repair",
    passed: r4.repairedNodesCount === 3 && r4.graphs.n8n.nodes[2].status === "repaired",
    expected: "3 repaired nodes across 3 engines",
    actual: `repaired=${r4.repairedNodesCount}, n8nNode=${r4.graphs.n8n.nodes[2].status}`,
    latencyMs: Math.max(1, Math.round(performance.now() - t4)),
  });

  // 5. Make & Zapier Native Patch Generation
  const t5 = performance.now();
  const makePatch = synthesizeNodeRepair("make", "schema_null_ref");
  const zapPatch = synthesizeNodeRepair("zapier", "429_rate_limit");
  results.push({
    id: "eval-05",
    name: "Generates platform-native Make ifempty() and Zapier Autoreplay patches",
    category: "self_heal_repair",
    passed: makePatch.after.includes("ifempty") && zapPatch.after.includes("Autoreplay"),
    expected: "Native Make ifempty + Zapier Autoreplay",
    actual: `${makePatch.after} | ${zapPatch.after}`,
    latencyMs: Math.max(1, Math.round(performance.now() - t5)),
  });

  // 6. Tri-Engine Schema Fidelity
  const t6 = performance.now();
  const compiled = compileTriEngineBlueprints(PROBLEM_SCENARIOS[0]);
  results.push({
    id: "eval-06",
    name: "Compiles valid visual graphs + native JSON for n8n, Make.com, and Zapier",
    category: "schema_fidelity",
    passed:
      compiled.n8n.nodes.length === 6 &&
      compiled.make.nodes.length === 6 &&
      compiled.zapier.nodes.length === 6 &&
      Boolean((compiled.make.nativeJson as Record<string, unknown>).router),
    expected: "6 nodes/engine + native router JSON",
    actual: `n8n=${compiled.n8n.nodes.length}, make=${compiled.make.nodes.length}, zap=${compiled.zapier.nodes.length}`,
    latencyMs: Math.max(1, Math.round(performance.now() - t6)),
  });

  // 7. Scoped MCP RBAC Enforcement
  const t7 = performance.now();
  const blockedMcp = await handleMcpJsonRpc(
    { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "approve_hitl_payout", arguments: { runId: "x" } } },
    ["read:runs"]
  );
  results.push({
    id: "eval-07",
    name: "MCP denies guarded HITL payout without approve:hitl scope",
    category: "mcp_rbac",
    passed: Boolean((blockedMcp as { error?: { code?: number } }).error?.code === -32003),
    expected: "JSON-RPC error -32003",
    actual: JSON.stringify((blockedMcp as { error?: unknown }).error || "allowed"),
    latencyMs: Math.max(1, Math.round(performance.now() - t7)),
  });

  // 8. Cryptographic HMAC Audit Ledger Integrity
  const t8 = performance.now();
  const samplePayload = { id: "a1", runId: "r1", action: "hitl_approved" };
  const sig = signAuditRecord(samplePayload, "GENESIS");
  const okHmac = verifyAuditRecord(samplePayload, "GENESIS", sig) && !verifyAuditRecord({ ...samplePayload, action: "tampered" }, "GENESIS", sig);
  results.push({
    id: "eval-08",
    name: "Detects audit tampering via chained SHA-256 HMAC verification",
    category: "hmac_integrity",
    passed: okHmac,
    expected: "valid=true, tampered=false",
    actual: `verified=${okHmac}`,
    latencyMs: Math.max(1, Math.round(performance.now() - t8)),
  });

  const passed = results.filter((r) => r.passed).length;
  return {
    timestamp: new Date().toISOString(),
    total: results.length,
    passed,
    failed: results.length - passed,
    passRate: Math.round((passed / results.length) * 100),
    results,
  };
}
