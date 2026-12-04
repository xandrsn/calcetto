import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;

const g = globalThis as unknown as { __calcettoDb?: Promise<DB> };

/**
 * Production: DATABASE_URL (Neon / any Postgres).
 * Local dev without one: an embedded PGlite database in `.data/pglite`, so the
 * whole app runs with zero services. Both expose the same Drizzle API.
 */
async function create(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const client = postgres(url, { max: 5, prepare: false });
    return drizzlePg(client, { schema });
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const dir = process.env.PGLITE_DIR ?? ".data/pglite";
  const { mkdirSync } = await import("node:fs");
  if (!dir.includes("://")) mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  const db = drizzle(client, { schema }) as unknown as DB;
  const { migrateDb } = await import("./migrate");
  await migrateDb(db); // local only: keep the embedded DB on the latest schema
  return db;
}

export function getDb(): Promise<DB> {
  g.__calcettoDb ??= create();
  return g.__calcettoDb;
}

export { schema };
