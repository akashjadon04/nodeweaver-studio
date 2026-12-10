import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, hasDatabaseUrl } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  let dbConnected = false;
  if (hasDatabaseUrl()) {
    try {
      await getDb().execute(sql`SELECT 1`);
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  }

  return NextResponse.json({
    status: "ok",
    service: "nodeweaver-studio",
    engines: ["n8n", "make", "zapier"],
    mcpEndpoint: "/api/mcp",
    storageEngine: "neon-postgres-sql",
    authEngine: "better-auth",
    databaseConfigured: hasDatabaseUrl(),
    databaseConnected: dbConnected,
    timestamp: new Date().toISOString(),
  });
}
