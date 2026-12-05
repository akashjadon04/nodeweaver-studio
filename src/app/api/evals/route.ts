import { NextResponse } from "next/server";
import { runEvalBenchmarkSuite } from "@/lib/evals/suite";

export async function GET() {
  const report = await runEvalBenchmarkSuite();
  return NextResponse.json(report);
}

export async function POST() {
  const report = await runEvalBenchmarkSuite();
  return NextResponse.json(report);
}
