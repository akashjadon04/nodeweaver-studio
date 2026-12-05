import { runEvalBenchmarkSuite } from "../src/lib/evals/suite";

async function main() {
  const report = await runEvalBenchmarkSuite();
  console.log(`\nNodeWeaver Studio Eval Suite — ${report.passed}/${report.total} passed (${report.passRate}%)`);
  for (const r of report.results) {
    console.log(`  [${r.passed ? "PASS" : "FAIL"}] ${r.id} (${r.category}): ${r.name} -> ${r.actual}`);
  }
  if (report.failed > 0) {
    process.exit(1);
  }
}

main();
