import { describe, expect, it } from "vitest";
import { runEvalBenchmarkSuite } from "@/lib/evals/suite";
import { compileMakeBlueprint, compileN8nWorkflow, compileZapierSpec } from "@/lib/engines/compilers";
import { runShieldAgent } from "@/lib/agents/shield";
import { SAMPLE_SCENARIOS } from "@/lib/scenarios";

describe("RelayFlow AI Multi-Engine Automation Platform", () => {
  it("passes all 8 reliability, shield, HITL, DLQ, and MCP eval benchmarks", async () => {
    const report = await runEvalBenchmarkSuite();
    expect(report.failed).toBe(0);
    expect(report.passed).toBe(8);
  });

  it("compiles schema-valid workflows across n8n, Make.com, and Zapier", () => {
    const evt = SAMPLE_SCENARIOS[0];
    const shield = runShieldAgent(evt);
    const dummyTriage = {
      category: "refund_eligible" as const,
      severity: "medium" as const,
      recommendedAction: "issue_replacement",
      summary: "Damaged item confirmed",
      confidence: 0.92,
      draftCustomerReply: "Replacement initiated",
      evidenceQuotes: [{ claim: "damage", quote: "cracked along the rim", verifiedInSource: true }],
      hallucinationGuardPassed: true,
      provider: "GroundedPolicyEngine-v1",
      mode: "policy_grounding_fallback" as const,
      durationMs: 1,
    };

    const n8n = compileN8nWorkflow(evt, shield, dummyTriage);
    const make = compileMakeBlueprint(evt, shield, dummyTriage);
    const zapier = compileZapierSpec(evt, shield, dummyTriage);

    expect(n8n.schemaValid).toBe(true);
    expect(make.schemaValid).toBe(true);
    expect(zapier.schemaValid).toBe(true);
  });
});
