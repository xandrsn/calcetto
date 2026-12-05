import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { fetchCalendar, fetchEventsOn, fetchRoster, fetchSummary, fetchTeams, type EspnEvent } from "./espn";
import { findPhotosBatch } from "./photos";
import { clubKey, fetchOfficialRounds } from "./rounds";
import { assignMatchdays, computeWindow, DAY } from "@/lib/game/schedule";
import { deriveRating } from "@/lib/game/rules";
import { pickBetTemplate } from "@/lib/game/bets";

const { teams, players, fixtures, matchdays, playerStats, bets, kv } = schema;

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

async function kvGet<T>(db: DB, key: string): Promise<T | null> {
  const [row] = await db.select().from(kv).where(eq(kv.key, key));
  return (row?.value as T) ?? null;
}
export async function kvSet(db: DB, key: string, value: unknown) {
  await db
    .insert(kv)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: kv.key, set: { value, updatedAt: new Date() } });
}
export { kvGet };

// ── Teams & players ─────────────────────────────────────────────────────────

export async function syncRosters(db: DB, opts: { photos?: boolean; log?: (s: string) => void } = {}) {
  const log = opts.log ?? (() => {});
  const ts = await fetchTeams();
  for (const t of ts) {
    await db.insert(teams).values(t).onConflictDoUpdate({
      target: teams.id,
      set: { name: t.name, short: t.short, color: t.color, altColor: t.altColor, logo: t.logo },
    });
  }
  const rosters = await pool(ts, 5, async (t) => ({ team: t.id, list: await fetchRoster(t.id) }));
  const seen = new Set<string>();
  let added = 0;
  for (const { team, list } of rosters) {
    for (const p of list) {
      seen.add(p.id);
      const res = await db
        .insert(players)
        .values({ id: p.id, name: p.name, shortName: p.shortName, teamId: team, position: p.position, jersey: p.jersey, age: p.age, nationality: p.nationality, active: true })
        .onConflictDoUpdate({
          target: players.id,
          set: { name: p.name, shortName: p.shortName, teamId: team, jersey: p.jersey, age: p.age, nationality: p.nationality, active: true },
        })
        .returning({ id: players.id });
      added += res.length;
    }
  }
  // Players who left La Liga (only if every roster loaded).
  if (rosters.every((r) => r.list.length > 10)) {
    const all = await db.select({ id: players.id }).from(players).where(eq(players.active, true));
    const gone = all.map((p) => p.id).filter((id) => !seen.has(id));
    if (gone.length) await db.update(players).set({ active: false }).where(inArray(players.id, gone));
    log(`rosters: ${seen.size} players, ${gone.length} left the league`);
  }
  if (opts.photos) await syncPhotos(db, { log });
  return { teams: ts.length, players: seen.size };
}

/** Look up photos for players never checked (or re-check misses after 30 days). */
export async function syncPhotos(db: DB, opts: { limit?: number; log?: (s: string) => void } = {}) {
  const log = opts.log ?? (() => {});
  const stale = new Date(Date.now() - 30 * DAY);
  const todo = await db
    .select({ id: players.id, name: players.name, age: players.age })
    .from(players)
    .where(sql`${players.photoUrl} is null and (${players.photoCheckedAt} is null or ${players.photoCheckedAt} < ${stale.toISOString()})`)
    .limit(opts.limit ?? 2000);
  let found = 0;
  for (let i = 0; i < todo.length; i += 60) {
    const chunk = todo.slice(i, i + 60);
    const got = await findPhotosBatch(chunk);
    for (const p of chunk) {
      const ph = got.get(p.id);
      await db
        .update(players)
        .set(ph ? { photoUrl: ph.url, photoCredit: ph.credit, photoCheckedAt: new Date() } : { photoCheckedAt: new Date() })
        .where(eq(players.id, p.id));
      if (ph) found++;
    }
    log(`photos: ${Math.min(i + 60, todo.length)}/${todo.length} checked, ${found} found`);
    await new Promise((r) => setTimeout(r, 1200));
  }
  return { checked: todo.length, found };
}

// ── Schedule ────────────────────────────────────────────────────────────────

type Rounds = { map: Record<string, number>; cursor: number; at: string };

/**
 * Official round numbers, cached in kv. `all` fetches the 38 rounds (seed, ~90 s);
 * otherwise each call refreshes the next 4 rounds, so a 15-min cron re-reads
 * the whole season every few hours without ever running long.
 */
export async function refreshOfficialRounds(db: DB, opts: { all?: boolean; log?: (s: string) => void } = {}) {
  const cur = (await kvGet<Rounds>(db, "official_rounds")) ?? { map: {}, cursor: 1, at: "" };
  const rounds = opts.all ? undefined : Array.from({ length: 4 }, (_, i) => ((cur.cursor - 1 + i) % 38) + 1);
  try {
    const got = await fetchOfficialRounds({ rounds, log: opts.log });
    const map = opts.all ? {} : { ...cur.map };
    if (!opts.all) for (const [k, r] of Object.entries(map)) if (rounds!.includes(r)) delete map[k];
    for (const [k, r] of got) map[k] = r;
    const next: Rounds = { map, cursor: opts.all ? 1 : ((cur.cursor - 1 + 4) % 38) + 1, at: new Date().toISOString() };
    await kvSet(db, "official_rounds", next);
    return next.map;
  } catch (e) {
    opts.log?.(`official rounds failed: ${(e as Error).message}`);
    return cur.map;
  }
}

export type ScheduleChange = {
  fixtureId: string;
  matchday: number;
  kind: "moved" | "postponed" | "rescheduled" | "new" | "matchday";
  from?: Date | null;
  to?: Date | null;
};

const ymd = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");

/**
 * Pull fixtures from ESPN. `full` walks the whole season calendar (daily);
 * otherwise only the dates from 4 days ago to 3 weeks ahead (every tick).
 * Kickoff moves, postponements and new dates are recorded as changes.
 */
export async function syncSchedule(db: DB, opts: { full?: boolean; now?: Date; log?: (s: string) => void } = {}) {
  const now = opts.now ?? new Date();
  const log = opts.log ?? (() => {});
  let calendar = await kvGet<{ at: string; dates: string[] }>(db, "espn_calendar");
  if (!calendar || opts.full || now.getTime() - new Date(calendar.at).getTime() > DAY) {
    calendar = { at: now.toISOString(), dates: await fetchCalendar() };
    await kvSet(db, "espn_calendar", calendar);
  }
  let dates = calendar.dates;
  if (!opts.full) {
    const lo = ymd(new Date(now.getTime() - 4 * DAY));
    const hi = ymd(new Date(now.getTime() + 21 * DAY));
    dates = dates.filter((d) => d >= lo && d <= hi);
    // Also re-check the dates of unfinished fixtures whose kickoff has passed
    // (live games, late results, games postponed on the day).
    const open = await db
      .select({ kickoff: fixtures.kickoff })
      .from(fixtures)
      .where(sql`${fixtures.status} in ('scheduled','live') and ${fixtures.kickoff} < ${now.toISOString()}`);
    for (const f of open) if (f.kickoff) dates.push(ymd(f.kickoff));
    dates = [...new Set(dates)];
  }
  const perDay = await pool(dates, 6, async (d) => {
    try {
      return await fetchEventsOn(d);
    } catch {
      return null;
    }
  });
  const events = new Map<string, EspnEvent>();
  // A postponed game can appear on its old date (POSTPONED) and its new date;
  // the non-postponed occurrence wins.
  for (const list of perDay) for (const e of list ?? []) {
    const prev = events.get(e.id);
    if (!prev || (prev.status === "postponed" && e.status !== "postponed")) events.set(e.id, e);
  }
  const fetchedAll = perDay.every((x) => x !== null);

  const existing = await db.select().from(fixtures);
  const byId = new Map(existing.map((f) => [f.id, f]));
  const fresh = [...events.values()].filter((e) => !byId.has(e.id));
  const teamName = new Map((await db.select().from(teams)).map((t) => [t.id, t.name]));
  const official = (await kvGet<Rounds>(db, "official_rounds"))?.map ?? {};
  const officialOf = (homeId: string, awayId: string) =>
    official[`${clubKey(teamName.get(homeId) ?? "")}|${clubKey(teamName.get(awayId) ?? "")}`] as number | undefined;
  // Official numbers first; the free-slot heuristic only for anything unmatched.
  const withOfficial = fresh.filter((e) => officialOf(e.homeId, e.awayId));
  const heuristic = assignMatchdays(
    [...existing, ...withOfficial.map((e) => ({ homeId: e.homeId, awayId: e.awayId, matchday: officialOf(e.homeId, e.awayId)! }))],
    fresh.filter((e) => !officialOf(e.homeId, e.awayId)),
  );
  const changes: ScheduleChange[] = [];

  for (const e of fresh) {
    const md = officialOf(e.homeId, e.awayId) ?? heuristic.get(e.id)!;
    await db.insert(fixtures).values({
      id: e.id, matchday: md, homeId: e.homeId, awayId: e.awayId, kickoff: e.kickoff, originalKickoff: e.kickoff,
      status: e.status, homeScore: e.homeScore, awayScore: e.awayScore,
    }).onConflictDoNothing();
    const tpl = pickBetTemplate(e.id);
    await db.insert(bets).values({ fixtureId: e.id, kind: tpl.kind, question: tpl.question, options: tpl.options });
    if (existing.length) changes.push({ fixtureId: e.id, matchday: md, kind: "new", to: e.kickoff });
  }

  for (const e of events.values()) {
    const cur = byId.get(e.id);
    if (!cur) continue;
    const set: Partial<typeof fixtures.$inferInsert> = {};
    if (cur.status !== e.status) set.status = e.status;
    if (cur.homeScore !== e.homeScore || cur.awayScore !== e.awayScore) {
      set.homeScore = e.homeScore;
      set.awayScore = e.awayScore;
    }
    if (!cur.pinned && e.status !== "postponed") {
      const moved = !cur.kickoff || Math.abs(cur.kickoff.getTime() - e.kickoff.getTime()) >= 60_000;
      if (moved) {
        set.kickoff = e.kickoff;
        const big = !cur.kickoff || Math.abs(cur.kickoff.getTime() - e.kickoff.getTime()) >= 30 * 60_000;
        if (big) changes.push({ fixtureId: e.id, matchday: cur.matchday, kind: cur.status === "postponed" ? "rescheduled" : "moved", from: cur.kickoff, to: e.kickoff });
      }
    }
    if (e.status === "postponed" && cur.status !== "postponed") {
      changes.push({ fixtureId: e.id, matchday: cur.matchday, kind: "postponed", from: cur.kickoff });
    }
    if (Object.keys(set).length) await db.update(fixtures).set({ ...set, updatedAt: now }).where(eq(fixtures.id, e.id));
  }

  // LaLiga re-assigned a fixture to another jornada → follow it, unless either
  // matchday has already locked (then its points are tied to that lineup).
  const mdRows = await db.select().from(matchdays);
  const lockedMd = new Set(mdRows.filter((m) => m.lockedAt).map((m) => m.number));
  for (const f of existing) {
    if (f.pinned) continue;
    const r = officialOf(f.homeId, f.awayId);
    if (!r || r === f.matchday) continue;
    if (lockedMd.has(f.matchday) || lockedMd.has(r)) continue;
    await db.update(fixtures).set({ matchday: r, updatedAt: now }).where(eq(fixtures.id, f.id));
    await db.update(playerStats).set({ matchday: r }).where(eq(playerStats.fixtureId, f.id));
    changes.push({ fixtureId: f.id, matchday: r, kind: "matchday", from: f.kickoff, to: f.kickoff });
  }

  // Full sync only: a past, unfinished fixture that ESPN no longer lists on any
  // date has been postponed without a new date.
  if (opts.full && fetchedAll) {
    for (const f of existing) {
      if (events.has(f.id) || f.pinned) continue;
      if ((f.status === "scheduled" || f.status === "live") && f.kickoff && f.kickoff < new Date(now.getTime() - DAY)) {
        await db.update(fixtures).set({ status: "postponed", updatedAt: now }).where(eq(fixtures.id, f.id));
        changes.push({ fixtureId: f.id, matchday: f.matchday, kind: "postponed", from: f.kickoff });
      }
    }
  }
  log(`schedule: ${events.size} events (${fresh.length} new, ${changes.length} changes)`);
  const windowChanges = await recomputeWindows(db);
  return { events: events.size, added: fresh.length, changes, windowChanges };
}

/**
 * Recompute each unlocked matchday's phase times from its fixtures. Returns
 * matchdays whose lock moved by 30 min or more (worth telling people about).
 */
export async function recomputeWindows(db: DB) {
  const all = await db.select().from(fixtures);
  const mds = await db.select().from(matchdays);
  const byNum = new Map(mds.map((m) => [m.number, m]));
  const groups = new Map<number, typeof all>();
  for (const f of all) groups.set(f.matchday, [...(groups.get(f.matchday) ?? []), f]);
  const moved: { matchday: number; from: Date | null; to: Date }[] = [];
  for (const [num, fx] of groups) {
    const cur = byNum.get(num);
    if (cur?.lockedAt || cur?.manualWindow) continue;
    const w = computeWindow(fx);
    const values = {
      windowStart: w?.windowStart ?? null,
      windowEnd: w?.windowEnd ?? null,
      cardsOpenAt: w?.cardsOpenAt ?? null,
      lockAt: w?.lockAt ?? null,
    };
    if (!cur) {
      await db.insert(matchdays).values({ number: num, ...values }).onConflictDoNothing();
      continue;
    }
    const same = (a: Date | null, b: Date | null) => (a?.getTime() ?? 0) === (b?.getTime() ?? 0);
    if (same(cur.lockAt, values.lockAt) && same(cur.windowEnd, values.windowEnd) && same(cur.windowStart, values.windowStart)) continue;
    await db.update(matchdays).set(values).where(eq(matchdays.number, num));
    if (cur.lockAt && values.lockAt && Math.abs(cur.lockAt.getTime() - values.lockAt.getTime()) >= 30 * 60_000) {
      moved.push({ matchday: num, from: cur.lockAt, to: values.lockAt });
    }
  }
  return moved;
}

// ── Box scores ──────────────────────────────────────────────────────────────

/** Pull player stats for finished fixtures that haven't been ingested yet. */
export async function ingestStats(db: DB, opts: { log?: (s: string) => void; fixtureIds?: string[] } = {}) {
  const log = opts.log ?? (() => {});
  const todo = opts.fixtureIds
    ? await db.select().from(fixtures).where(inArray(fixtures.id, opts.fixtureIds))
    : await db.select().from(fixtures).where(and(eq(fixtures.status, "finished"), isNull(fixtures.statsIngestedAt)));
  const known = new Set((await db.select({ id: players.id }).from(players)).map((p) => p.id));
  const touched = new Set<string>();
  for (const f of todo) {
    let s;
    try {
      s = await fetchSummary(f.id);
    } catch (e) {
      log(`summary ${f.id} failed: ${(e as Error).message}`);
      continue;
    }
    if (s.status !== "finished") continue;
    const hs = s.homeScore ?? f.homeScore ?? 0;
    const as = s.awayScore ?? f.awayScore ?? 0;
    const pos = new Map((await db.select({ id: players.id, position: players.position }).from(players)).map((p) => [p.id, p.position]));
    for (const l of s.lines) {
      if (!known.has(l.playerId)) {
        // Mid-season signing not yet in our rosters.
        await db.insert(players).values({ id: l.playerId, name: l.name, shortName: l.shortName, teamId: l.teamId, position: l.position, jersey: l.jersey }).onConflictDoNothing();
        known.add(l.playerId);
        pos.set(l.playerId, l.position);
      }
      if (l.minutes <= 0) continue;
      const isHome = l.teamId === s.homeId;
      const conceded = isHome ? as : hs;
      const teamGoals = isHome ? hs : as;
      const position = pos.get(l.playerId) ?? l.position;
      const rating = deriveRating({ position, minutes: l.minutes, goals: l.goals, assists: l.assists, yellow: l.yellow, red: l.red, conceded, teamGoals });
      const row = { fixtureId: f.id, playerId: l.playerId, matchday: f.matchday, minutes: l.minutes, goals: l.goals, assists: l.assists, yellow: l.yellow, red: l.red, conceded, rating };
      await db.insert(playerStats).values(row).onConflictDoUpdate({
        target: [playerStats.fixtureId, playerStats.playerId],
        set: { minutes: row.minutes, goals: row.goals, assists: row.assists, yellow: row.yellow, red: row.red, conceded, rating },
      });
      touched.add(l.playerId);
    }
    await db.update(fixtures).set({ statsIngestedAt: new Date(), homeScore: hs, awayScore: as, status: "finished" }).where(eq(fixtures.id, f.id));
    log(`stats: fixture ${f.id} (${s.lines.filter((l) => l.minutes > 0).length} players)`);
  }
  if (touched.size) await refreshPlayerTotals(db, [...touched]);
  return { fixtures: todo.length, players: touched.size };
}

export async function refreshPlayerTotals(db: DB, ids: string[]) {
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const rows = await db
      .select({
        id: playerStats.playerId,
        goals: sql<number>`coalesce(sum(${playerStats.goals}),0)::int`,
        assists: sql<number>`coalesce(sum(${playerStats.assists}),0)::int`,
        apps: sql<number>`count(*)::int`,
        rsum: sql<number>`coalesce(sum(coalesce(${playerStats.ratingOverride}, ${playerStats.rating})),0)::float`,
      })
      .from(playerStats)
      .where(inArray(playerStats.playerId, chunk))
      .groupBy(playerStats.playerId);
    for (const r of rows) {
      await db.update(players).set({ goals: r.goals, assists: r.assists, appearances: r.apps, ratingSum: r.rsum }).where(eq(players.id, r.id));
    }
  }
}
