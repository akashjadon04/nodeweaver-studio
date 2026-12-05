import { NextResponse } from "next/server";
import { ensureSeededState, getStateSnapshot } from "@/lib/store";

export async function GET() {
  await ensureSeededState("http://127.0.0.1:3005");
  const snap = getStateSnapshot();
  return NextResponse.json({
    status: "ok",
    service: "nodeweaver-studio",
    engines: ["n8n", "make", "zapier"],
    mcpEndpoint: "/api/mcp",
    runsCount: snap.runs.length,
    openDlqCount: snap.dlq.filter((d) => d.status === "open").length,
    spendUsedUsd: snap.spendUsedUsd,
  });
}
