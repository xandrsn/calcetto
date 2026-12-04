/** Run one cron pass locally:  npm run tick [-- --full] */
import { getDb } from "../src/lib/db";
import { tick } from "../src/lib/server/tick";

(async () => {
  const r = await tick(await getDb(), { full: process.argv.includes("--full") });
  console.log(JSON.stringify(r, null, 2));
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
