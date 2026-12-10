import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type NodeWeaverDatabase = NodePgDatabase<typeof schema>;

interface GlobalDbCache {
  __nwPool?: Pool;
  __nwDb?: NodeWeaverDatabase;
}

const g = globalThis as unknown as GlobalDbCache;

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured for NodeWeaver Studio Neon Postgres.");
  }
  if (!g.__nwPool) {
    g.__nwPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 15000,
    });
    attachDatabasePool(g.__nwPool);
  }
  return g.__nwPool;
}

export function getDb(): NodeWeaverDatabase {
  if (!g.__nwDb) {
    g.__nwDb = drizzle(getPool(), { schema });
  }
  return g.__nwDb;
}

export { schema };
