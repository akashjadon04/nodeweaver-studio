import { NextResponse } from "next/server";
import { getStateSnapshot } from "@/lib/store";

export async function GET() {
  const snap = getStateSnapshot();
  return NextResponse.json({
    status: "ok",
    service: "relayflow-automations",
    engines: ["n8n", "make", "zapier"],
    mcpEndpoint: "/api/mcp",
    runsCount: snap.runs.length,
    openDlqCount: snap.dlq.filter((d) => d.status === "open").length,
    paused: snap.paused,
  });
}
