import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  __ssPool?: Pool;
  __ssDb?: ReturnType<typeof drizzle<typeof schema>>;
};

export function getPool(): Pool {
  if (!globalForDb.__ssPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not configured. Set DATABASE_URL in your .env file."
      );
    }
    globalForDb.__ssPool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX ?? 5),
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalForDb.__ssPool;
}

export function getDb() {
  if (!globalForDb.__ssDb) {
    globalForDb.__ssDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__ssDb;
}

export type Database = ReturnType<typeof getDb>;
export { schema };
