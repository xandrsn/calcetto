import path from "node:path";
import type { DB } from "./index";

/** Apply SQL migrations from /drizzle with the right migrator for the driver in use. */
export async function migrateDb(db: DB) {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  if (process.env.DATABASE_URL) {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    await migrate(db, { migrationsFolder });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db as never, { migrationsFolder });
  }
}
