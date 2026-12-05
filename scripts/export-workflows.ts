import fs from "node:fs";
import path from "node:path";
import { runShieldAgent } from "../src/lib/agents/shield";
import { runPolicyTriageAgent } from "../src/lib/agents/triage";
import {
  compileMakeBlueprint,
  compileN8nWorkflow,
  compileZapierSpec,
} from "../src/lib/engines/compilers";
import { SAMPLE_SCENARIOS } from "../src/lib/scenarios";

async function main() {
  const dirs = ["workflows/n8n", "workflows/make", "workflows/zapier"];
  for (const d of dirs) {
    fs.mkdirSync(path.resolve(process.cwd(), d), { recursive: true });
  }

  for (const scenario of SAMPLE_SCENARIOS) {
    const shield = runShieldAgent(scenario);
    const triage = await runPolicyTriageAgent(scenario, shield, { allowRemoteLlm: false });
    const n8n = compileN8nWorkflow(scenario, shield, triage);
    const make = compileMakeBlueprint(scenario, shield, triage);
    const zapier = compileZapierSpec(scenario, shield, triage);

    fs.writeFileSync(
      path.resolve(process.cwd(), `workflows/n8n/${scenario.id}.json`),
      JSON.stringify(n8n.artifactJson, null, 2) + "\n"
    );
    fs.writeFileSync(
      path.resolve(process.cwd(), `workflows/make/${scenario.id}.blueprint.json`),
      JSON.stringify(make.artifactJson, null, 2) + "\n"
    );
    fs.writeFileSync(
      path.resolve(process.cwd(), `workflows/zapier/${scenario.id}.zap.json`),
      JSON.stringify(zapier.artifactJson, null, 2) + "\n"
    );
  }
  console.log("Exported n8n, Make.com, and Zapier artifacts for", SAMPLE_SCENARIOS.length, "scenarios.");
}

main();
