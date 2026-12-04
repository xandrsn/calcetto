/** Runs on deploy (see package.json "build"): applies migrations to DATABASE_URL. */
import { getDb } from "../src/lib/db";
import { migrateDb } from "../src/lib/db/migrate";

(async () => {
  if (!process.env.DATABASE_URL) {
    console.log("migrate: no DATABASE_URL, skipping (local PGlite migrates itself)");
    return;
  }
  await migrateDb(await getDb());
  console.log("migrate: done");
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
