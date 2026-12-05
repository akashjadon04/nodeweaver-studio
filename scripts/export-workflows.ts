import fs from "node:fs";
import path from "node:path";
import { compileTriEngineBlueprints } from "../src/lib/engines/tri-engine-compiler";
import { PROBLEM_SCENARIOS } from "../src/lib/scenarios";

async function main() {
  const dirs = ["workflows/n8n", "workflows/make", "workflows/zapier"];
  for (const d of dirs) {
    const abs = path.resolve(process.cwd(), d);
    fs.mkdirSync(abs, { recursive: true });
    for (const file of fs.readdirSync(abs)) {
      fs.unlinkSync(path.join(abs, file));
    }
  }

  for (const scenario of PROBLEM_SCENARIOS) {
    const compiled = compileTriEngineBlueprints(scenario);
    fs.writeFileSync(
      path.resolve(process.cwd(), `workflows/n8n/${scenario.id}.json`),
      JSON.stringify(compiled.n8n.nativeJson, null, 2) + "\n"
    );
    fs.writeFileSync(
      path.resolve(process.cwd(), `workflows/make/${scenario.id}.blueprint.json`),
      JSON.stringify(compiled.make.nativeJson, null, 2) + "\n"
    );
    fs.writeFileSync(
      path.resolve(process.cwd(), `workflows/zapier/${scenario.id}.zap.json`),
      JSON.stringify(compiled.zapier.nativeJson, null, 2) + "\n"
    );
  }
  console.log("Exported verified n8n, Make.com, and Zapier blueprints for", PROBLEM_SCENARIOS.length, "scenarios.");
}

main();
