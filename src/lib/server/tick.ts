import { and, eq, inArray, isNull, isNotNull, sql, lt } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { CARDS, drawPack } from "@/lib/game/cards";
import { betPayouts, freePlayers, quinielaPoints, resolveDay, scorePlayers, validateCards, type Lineup, type PlayedCard, type StatLine } from "@/lib/game/engine";
import { round2, signOf, POSITIONS, SEASON_PICK_PTS, type Sign } from "@/lib/game/rules";
import { answerSpec, autoAnswer, type BoxRow } from "@/lib/game/bets";
import { HOUR, RESOLVE_GRACE, editableMatchday } from "@/lib/game/schedule";
import { publishOfficialBets } from "./bets";
import { retiredIn } from "./league";
import { ingestStats, kvGet, kvSet, syncSchedule, syncRosters, syncPhotos, refreshOfficialRounds, type ScheduleChange } from "./sync";
import { notifyUsers, fmtWhen, rows, appUrl, esc } from "./notify";

const S = schema;

const log = (s: string) => console.log(`[tick] ${s}`);

// ── Shared loaders ──────────────────────────────────────────────────────────

/** Managers who finished sign-up and play in a league. */
export async function activePlayers(db: DB) {
  return db.select().from(S.users).where(and(isNotNull(S.users.username), isNotNull(S.users.leagueId)));
}

/** userId → leagueId for everyone playing. */
async function leagueMap(db: DB) {
  return new Map((await activePlayers(db)).map((u) => [u.id, u.leagueId!]));
}

/** Split a list of users into their leagues. */
function byLeague(userIds: string[], lg: Map<string, string>) {
  const out = new Map<string, string[]>();
  for (const u of userIds) {
    const l = lg.get(u);
    if (!l) continue;
    out.set(l, [...(out.get(l) ?? []), u]);
  }
  return out;
}

async function teamNames(db: DB) {
  return new Map((await db.select().from(S.teams)).map((t) => [t.id, t]));
}

export async function standings(db: DB, leagueId?: string) {
  const us = (await activePlayers(db)).filter((u) => !leagueId || u.leagueId === leagueId);
  const sums = await db
    .select({ userId: S.matchdayScores.userId, total: sql<number>`coalesce(sum(${S.matchdayScores.total}),0)::float` })
    .from(S.matchdayScores)
    .groupBy(S.matchdayScores.userId);
  const byUser = new Map(sums.map((s) => [s.userId, s.total]));
  const picks = new Set(us.flatMap((u) => [u.pichichiPick, u.assistPick]).filter(Boolean) as string[]);
  const pl = picks.size ? await db.select().from(S.players).where(inArray(S.players.id, [...picks])) : [];
  const pm = new Map(pl.map((p) => [p.id, p]));
  return us
    .map((u) => {
      const season = (u.pichichiPick ? (pm.get(u.pichichiPick)?.goals ?? 0) : 0) * SEASON_PICK_PTS + (u.assistPick ? (pm.get(u.assistPick)?.assists ?? 0) : 0) * SEASON_PICK_PTS;
      const md = byUser.get(u.id) ?? 0;
      return { userId: u.id, username: u.username!, matchdays: round2(md), season, total: round2(md + season) };
    })
    .sort((a, b) => b.total - a.total);
}

async function statsFor(db: DB, fixtureIds: string[]): Promise<Record<string, StatLine>> {
  if (!fixtureIds.length) return {};
  const rs = await db.select().from(S.playerStats).where(inArray(S.playerStats.fixtureId, fixtureIds));
  const out: Record<string, StatLine> = {};
  for (const r of rs) {
    const pts = r.pointsOverride ?? r.points;
    const prev = out[r.playerId];
    out[r.playerId] = {
      points: prev?.points != null && pts != null ? prev.points + pts : (pts ?? prev?.points ?? null),
      goals: (prev?.goals ?? 0) + r.goals,
      assists: (prev?.assists ?? 0) + r.assists,
      conceded: (prev?.conceded ?? 0) + r.conceded,
      minutes: (prev?.minutes ?? 0) + r.minutes,
    };
  }
  return out;
}

async function contextFor(db: DB, md: number) {
  const snaps = await db.select().from(S.lineupSnapshots).where(eq(S.lineupSnapshots.matchday, md));
  const lineups: Record<string, Lineup> = {};
  for (const s of snaps) lineups[s.userId] = { players: [...s.starters, ...s.bench], captain: s.captain };
  const allPlayers = await db.select({ id: S.players.id, position: S.players.position }).from(S.players);
  const positions = Object.fromEntries(allPlayers.map((p) => [p.id, p.position]));
  const retired = new Set<string>(); // filled per league by forLeague()
  const prior = await db
    .select({ id: S.playerStats.playerId, goals: sql<number>`coalesce(sum(${S.playerStats.goals}),0)::int` })
    .from(S.playerStats)
    .where(lt(S.playerStats.matchday, md))
    .groupBy(S.playerStats.playerId);
  const priorGoals = Object.fromEntries(prior.map((p) => [p.id, p.goals]));
  const cardRows = await db.select().from(S.cards).where(and(eq(S.cards.matchday, md), eq(S.cards.status, "played")));
  const applied: PlayedCard[] = cardRows
    .filter((c) => c.outcome === "applied")
    .map((c) => ({ id: c.id, userId: c.userId, type: c.type, playedAt: c.playedAt!, targetUserId: c.targetUserId, targetPlayerId: c.targetPlayerId }));
  return { lineups, positions, retired, priorGoals, cards: applied, cardRows };
}

type Ctx = Awaited<ReturnType<typeof contextFor>>;

/** The slice of a matchday context that belongs to one league. */
async function forLeague(db: DB, ctx: Ctx, md: number, leagueId: string, members: string[]): Promise<Ctx> {
  const set = new Set(members);
  return {
    ...ctx,
    lineups: Object.fromEntries(Object.entries(ctx.lineups).filter(([u]) => set.has(u))),
    cards: ctx.cards.filter((c) => set.has(c.userId)),
    cardRows: ctx.cardRows.filter((c) => set.has(c.userId)),
    // A player retired by RETIRADA scores 0 from the matchday *after* the card.
    retired: await retiredIn(db, leagueId, md),
  };
}

async function participants(db: DB, md: number, fixtureIds: string[]) {
  const ids = new Set<string>();
  for (const s of await db.select({ u: S.lineupSnapshots.userId }).from(S.lineupSnapshots).where(eq(S.lineupSnapshots.matchday, md))) ids.add(s.u);
  if (fixtureIds.length) {
    for (const q of await db.select({ u: S.quinielaPicks.userId }).from(S.quinielaPicks).where(inArray(S.quinielaPicks.fixtureId, fixtureIds))) ids.add(q.u);
  }
  return [...ids];
}

async function activity(db: DB, kind: string, message: string, userId: string | null = null, meta?: Record<string, unknown>, leagueId: string | null = null) {
  await db.insert(S.activity).values({ kind, message, userId, meta, leagueId });
}

// ── Phase transitions ───────────────────────────────────────────────────────

/** Deal 5-card packs for a matchday (to everyone, or just the given users who have none yet). */
export async function dealPacks(db: DB, md: number, onlyUsers?: string[]) {
  const us = onlyUsers ?? (await activePlayers(db)).map((u) => u.id);
  if (!us.length) return [];
  const have = new Set(
    (await db.select({ u: S.cards.userId }).from(S.cards).where(and(eq(S.cards.matchday, md), inArray(S.cards.userId, us)))).map((r) => r.u),
  );
  const dealt: { userId: string; pack: string[] }[] = [];
  for (const u of us) {
    if (have.has(u)) continue;
    const pack = drawPack();
    await db.insert(S.cards).values(pack.map((type) => ({ userId: u, matchday: md, type })));
    dealt.push({ userId: u, pack });
  }
  return dealt;
}

async function openCards(db: DB, m: typeof S.matchdays.$inferSelect) {
  const dealt = await dealPacks(db, m.number);
  await db.update(S.matchdays).set({ packsDealtAt: new Date() }).where(eq(S.matchdays.number, m.number));
  await activity(db, "cards_open", `Jornada ${m.number}: se abren las cartas`);
  const byUser = new Map(dealt.map((d) => [d.userId, d.pack]));
  await notifyUsers(db, {
    pref: "phases",
    key: `cards_open:${m.number}`,
    build: (u) => {
      const pack = byUser.get(u.id) ?? [];
      return {
        subject: `Jornada ${m.number}: tienes 5 cartas nuevas`,
        title: "Se abren las cartas",
        preheader: `Puedes jugarlas hasta ${fmtWhen(m.lockAt)}`,
        body: `Tu sobre de la Jornada ${m.number} ya está aquí. Juégalas antes del cierre: <b style="color:#fff">${esc(fmtWhen(m.lockAt))}</b>.${pack.length ? rows(pack.map((c) => [CARDS[c]?.name ?? c, CARDS[c]?.short ?? ""])) : ""}Tu alineación queda bloqueada mientras dura la fase de cartas.`,
        cta: { label: "Abrir mis cartas", href: `${appUrl()}/cartas` },
      };
    },
  });
}

async function lockMatchday(db: DB, m: typeof S.matchdays.$inferSelect) {
  const now = new Date();
  const us = await activePlayers(db);
  const squads = await db.select().from(S.squadPlayers);
  const caps = new Map((await db.select().from(S.captains).where(eq(S.captains.matchday, m.number))).map((c) => [c.userId, c.playerId]));
  const pos = new Map((await db.select({ id: S.players.id, position: S.players.position }).from(S.players)).map((p) => [p.id, p.position]));
  for (const u of us) {
    const mine = squads.filter((s) => s.userId === u.id);
    if (!mine.length) continue;
    const order = (a: { playerId: string }, b: { playerId: string }) => POSITIONS.indexOf(pos.get(a.playerId) as never) - POSITIONS.indexOf(pos.get(b.playerId) as never);
    const starters = mine.filter((s) => s.starter).sort(order).map((s) => s.playerId);
    const bench = mine.filter((s) => !s.starter).sort(order).map((s) => s.playerId);
    const cap = caps.get(u.id);
    await db
      .insert(S.lineupSnapshots)
      .values({ userId: u.id, matchday: m.number, starters, bench, captain: cap && starters.includes(cap) ? cap : null, formation: u.formation })
      .onConflictDoNothing();
  }
  await db.update(S.cards).set({ status: "expired" }).where(and(eq(S.cards.matchday, m.number), eq(S.cards.status, "hand")));
  await db.update(S.matchdays).set({ lockedAt: now }).where(eq(S.matchdays.number, m.number));

  // Card outcomes are final once lineups freeze — reveal them now.
  const ctx = await contextFor(db, m.number);
  const played: PlayedCard[] = ctx.cardRows.map((c) => ({ id: c.id, userId: c.userId, type: c.type, playedAt: c.playedAt!, targetUserId: c.targetUserId, targetPlayerId: c.targetPlayerId }));
  const v = validateCards(played, ctx.lineups);
  for (const [id, outcome] of v.outcomes) await db.update(S.cards).set({ outcome }).where(eq(S.cards.id, id));
  await activity(db, "locked", `Jornada ${m.number} cerrada: alineaciones y cartas reveladas`);

  const names = new Map(us.map((u) => [u.id, u.username!]));
  const pl = new Map((await db.select({ id: S.players.id, name: S.players.shortName }).from(S.players)).map((p) => [p.id, p.name]));
  const incoming = new Map<string, [string, string][]>();
  for (const c of ctx.cardRows) {
    if (!c.targetUserId || CARDS[c.type]?.category !== "attack") continue;
    const o = v.outcomes.get(c.id);
    const label = `${names.get(c.userId) ?? "?"} · ${CARDS[c.type]?.name}${c.targetPlayerId ? ` → ${pl.get(c.targetPlayerId) ?? ""}` : ""}`;
    const res = o === "applied" ? (CARDS[c.type]?.short ?? "") : o === "blocked:captain" ? "Bloqueada (capitán)" : o === "blocked:shield" ? "Bloqueada (escudo)" : "Sin efecto (límite)";
    incoming.set(c.targetUserId, [...(incoming.get(c.targetUserId) ?? []), [label, res]]);
    await activity(db, "card", `${names.get(c.userId)} jugó ${CARDS[c.type]?.name} contra ${names.get(c.targetUserId)}`, c.userId, { card: c.type, outcome: o }, us.find((u) => u.id === c.userId)?.leagueId ?? null);
  }
  await notifyUsers(db, {
    pref: "attacks",
    key: `attacked:${m.number}`,
    userIds: [...incoming.keys()],
    build: (u) => ({
      subject: `Jornada ${m.number}: te han atacado`,
      title: "Cartas contra ti",
      preheader: `${incoming.get(u.id)!.length} carta(s) de tus rivales`,
      body: `Se han revelado las cartas de la Jornada ${m.number}. Esto es lo que te han jugado:${rows(incoming.get(u.id)!)}`,
      cta: { label: "Ver la jornada", href: `${appUrl()}/jornada` },
    }),
  });
}

// ── Scoring ─────────────────────────────────────────────────────────────────

type Fx = typeof S.fixtures.$inferSelect;

function cardTotals(fx: Fx[], statsRows: { fixtureId: string; yellow: number; red: number }[]) {
  const m = new Map<string, { yellows: number; reds: number }>();
  for (const f of fx) m.set(f.id, { yellows: 0, reds: 0 });
  for (const r of statsRows) {
    const t = m.get(r.fixtureId);
    if (t) { t.yellows += r.yellow; t.reds += r.red; }
  }
  return m;
}

/** Answer and pay out every bet on applied fixtures that isn't resolved yet. */
async function settleBets(db: DB, appliedFx: Fx[]) {
  const ids = appliedFx.map((f) => f.id);
  if (!ids.length) return {} as Record<string, number>;
  const open = await db.select().from(S.bets).where(and(inArray(S.bets.fixtureId, ids), isNull(S.bets.resolvedAt), eq(S.bets.void, false)));
  if (!open.length) return {};
  const sr = await db.select().from(S.playerStats).where(inArray(S.playerStats.fixtureId, ids));
  const box = (fid: string): BoxRow[] => sr.filter((r) => r.fixtureId === fid);
  const ct = cardTotals(appliedFx, sr);
  const lg = await leagueMap(db);
  const byId = new Map(appliedFx.map((f) => [f.id, f]));
  const out: Record<string, number> = {};
  for (const b of open) {
    const f = byId.get(b.fixtureId)!;
    const score = f.homeScore != null && f.awayScore != null ? { homeId: f.homeId, awayId: f.awayId, homeScore: f.homeScore, awayScore: f.awayScore } : null;
    const answer =
      b.answer ??
      (!score ? null : b.spec ? answerSpec(b.spec, score, box(f.id)) : autoAnswer(b.kind, { ...score, ...ct.get(f.id)! }, b.options));
    const picks = await db.select().from(S.betPicks).where(eq(S.betPicks.betId, b.id));
    if (!answer) {
      // Nothing can answer it (an old free-text question): void it.
      await db.update(S.bets).set({ void: true }).where(eq(S.bets.id, b.id));
      continue;
    }
    // Each league has its own pot: only its members' picks go in it.
    const groups = new Map<string, typeof picks>();
    for (const p of picks) {
      const l = lg.get(p.userId);
      if (l) groups.set(l, [...(groups.get(l) ?? []), p]);
    }
    for (const g of groups.values()) for (const [u, v] of Object.entries(betPayouts(g, answer))) out[u] = round2((out[u] ?? 0) + v);
    await db.update(S.bets).set({ answer, resolvedAt: new Date() }).where(eq(S.bets.id, b.id));
  }
  return out;
}

async function quinielaFor(db: DB, users: string[], appliedFx: Fx[], pleno: boolean) {
  const actual: Record<string, Sign> = {};
  for (const f of appliedFx) if (f.homeScore != null && f.awayScore != null) actual[f.id] = signOf(f.homeScore, f.awayScore);
  const ids = Object.keys(actual);
  const picks = ids.length ? await db.select().from(S.quinielaPicks).where(inArray(S.quinielaPicks.fixtureId, ids)) : [];
  const out: Record<string, number> = {};
  for (const u of users) {
    const mine = Object.fromEntries(picks.filter((p) => p.userId === u).map((p) => [p.fixtureId, p.sign]));
    out[u] = quinielaPoints(mine, actual, { pleno }).pts;
  }
  return out;
}

function pendingOf(fx: Fx[], appliedIds: Set<string>) {
  return fx.filter((f) => !appliedIds.has(f.id) && f.status !== "canceled");
}

async function resolveMain(db: DB, m: typeof S.matchdays.$inferSelect, rng: () => number = Math.random) {
  const fx = await db.select().from(S.fixtures).where(eq(S.fixtures.matchday, m.number));
  const ready = fx.filter((f) => f.status === "finished" && f.statsIngestedAt);
  const readyIds = new Set(ready.map((f) => f.id));
  const pending = pendingOf(fx, readyIds);
  const allCtx = await contextFor(db, m.number);
  const lg = await leagueMap(db);
  const userIds = (await participants(db, m.number, fx.map((f) => f.id))).filter((u) => lg.has(u));
  const stats = await statsFor(db, ready.map((f) => f.id));
  const bets = await settleBets(db, ready);
  const quiniela = await quinielaFor(db, userIds, ready, pending.length === 0);
  // Ownership %, the pitch-invader pool and El Chiringuito only make sense inside one league.
  const ps = { squad: {} as Record<string, number>, cards: {} as Record<string, number>, contributions: {} as Record<string, Record<string, number>>, notes: {} as Record<string, string[]> };
  const day = { totals: {} as ReturnType<typeof resolveDay>["totals"], pctFactor: {} as Record<string, number> };
  const leagueRank = new Map<string, string[]>();
  const leagueCards: typeof allCtx.cards = [];
  for (const [leagueId, members] of byLeague(userIds, lg)) {
    const ctx = await forLeague(db, allCtx, m.number, leagueId, members);
    const p = scorePlayers({ users: members, ...ctx }, stats, { pitchInvaderPool: freePlayers(stats, ctx.lineups), rng });
    const d = resolveDay({ users: members, squad: p.squad, cardPts: p.cards, bets, quiniela, cards: ctx.cards });
    Object.assign(ps.squad, p.squad); Object.assign(ps.cards, p.cards); Object.assign(ps.contributions, p.contributions); Object.assign(ps.notes, p.notes);
    Object.assign(day.totals, d.totals); Object.assign(day.pctFactor, d.pctFactor);
    leagueRank.set(leagueId, [...members].sort((a, b) => d.totals[b].total - d.totals[a].total));
    leagueCards.push(...ctx.cards);
  }

  for (const u of userIds) {
    const t = day.totals[u];
    const detail = { players: ps.contributions[u] ?? {}, notes: ps.notes[u] ?? [], pct: day.pctFactor[u] ?? 1 };
    await db
      .insert(S.matchdayScores)
      .values({ userId: u, matchday: m.number, ...t, detail })
      .onConflictDoUpdate({ target: [S.matchdayScores.userId, S.matchdayScores.matchday], set: { ...t, detail, updatedAt: new Date() } });
  }
  if (ready.length) await db.update(S.fixtures).set({ appliedAt: new Date() }).where(inArray(S.fixtures.id, ready.map((f) => f.id)));

  // Permanent / utility effects.
  for (const c of leagueCards) {
    if (c.type === "retirada" && c.targetPlayerId && lg.get(c.userId)) {
      await db.insert(S.leagueRetired).values({ leagueId: lg.get(c.userId)!, playerId: c.targetPlayerId, byUser: c.userId, matchday: m.number }).onConflictDoNothing();
    }
    const extra = c.type === "sub_extra" || c.type === "jeque" ? 1 : c.type === "mercado_invierno" ? 2 : 0;
    if (extra) await db.update(S.users).set({ signingCards: sql`${S.users.signingCards} + ${extra}` }).where(eq(S.users.id, c.userId));
  }
  const closed = pending.length === 0;
  await db.update(S.matchdays).set({ resolvedAt: new Date(), closedAt: closed ? new Date() : null }).where(eq(S.matchdays.number, m.number));

  const names = new Map((await activePlayers(db)).map((u) => [u.id, u.username!]));
  const tables = new Map<string, Awaited<ReturnType<typeof standings>>>();
  for (const [leagueId, ranked] of leagueRank) {
    if (ranked.length) await activity(db, "resolved", `Jornada ${m.number} resuelta. Ganador: ${names.get(ranked[0])} (${Math.round(day.totals[ranked[0]].total)} pts)`, ranked[0], undefined, leagueId);
    tables.set(leagueId, await standings(db, leagueId));
  }
  const teamsById = await teamNames(db);
  // Attacks received go inside the results email instead of a separate one.
  const plNames = new Map((await db.select({ id: S.players.id, name: S.players.shortName }).from(S.players)).map((p) => [p.id, p.name]));
  const against = new Map<string, [string, string][]>();
  for (const c of allCtx.cardRows) {
    if (!c.targetUserId || CARDS[c.type]?.category !== "attack") continue;
    const res = c.outcome === "applied" ? (CARDS[c.type]?.short ?? "") : c.outcome === "blocked:captain" ? "Bloqueada por tu capitán" : c.outcome === "blocked:shield" ? "Bloqueada por tu escudo" : "Sin efecto";
    against.set(c.targetUserId, [...(against.get(c.targetUserId) ?? []), [`${names.get(c.userId) ?? "?"}: ${CARDS[c.type]?.name}${c.targetPlayerId ? ` a ${plNames.get(c.targetPlayerId) ?? ""}` : ""}`, res]]);
  }
  const pendingLabel = pending.map((f) => `${teamsById.get(f.homeId)?.short ?? "?"}–${teamsById.get(f.awayId)?.short ?? "?"}`).join(", ");
  await notifyUsers(db, {
    pref: "results",
    key: `results:${m.number}`,
    userIds,
    build: (u) => {
      const t = day.totals[u.id];
      const pos = (leagueRank.get(u.leagueId ?? "") ?? []).indexOf(u.id) + 1;
      const overall = (tables.get(u.leagueId ?? "") ?? []).findIndex((r) => r.userId === u.id) + 1;
      return {
        subject: `Jornada ${m.number}: ${Math.round(t.total)} puntos (${pos}º)`,
        title: `Has sumado ${Math.round(t.total)} puntos`,
        preheader: `${pos}º de la jornada · ${overall}º en la general`,
        body:
          `Quedas <b style="color:#fff">${pos}º</b> en la Jornada ${m.number} y <b style="color:#fff">${overall}º</b> en la general.` +
          rows([
            ["Equipo", fmt(t.squad)],
            ["Quiniela", fmt(t.quiniela)],
            ["Apuestas", fmt(t.bets)],
            ["Cartas", fmt(t.cards)],
            ...(t.ffp ? [["El Chiringuito", fmt(t.ffp)] as [string, string]] : []),
          ]) +
          (against.get(u.id)?.length ? `Cartas que te jugaron:${rows(against.get(u.id)!)}` : "") +
          (pending.length ? `Quedan partidos aplazados (${esc(pendingLabel)}). Sus puntos se sumarán a esta jornada cuando se jueguen.` : ""),
        cta: { label: "Ver la clasificación", href: `${appUrl()}/clasificacion` },
      };
    },
  });
  log(`resolved md ${m.number} (${ready.length} fixtures, ${pending.length} pending)`);
}

const fmt = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n)}`;

/** Score fixtures that finished after their matchday resolved (split / postponed games). */
async function applyLate(db: DB, m: typeof S.matchdays.$inferSelect) {
  const fx = await db.select().from(S.fixtures).where(eq(S.fixtures.matchday, m.number));
  const fresh = fx.filter((f) => !f.appliedAt && f.status === "finished" && f.statsIngestedAt);
  const appliedNow = fx.filter((f) => f.appliedAt || fresh.includes(f));
  const appliedIds = new Set(appliedNow.map((f) => f.id));
  const pending = pendingOf(fx, appliedIds);
  // Custom bets the admin answered after resolution are settled here too.
  const bets = await settleBets(db, appliedNow);
  if (!fresh.length && !Object.keys(bets).length) {
    if (!pending.length) {
      const openBets = await db.select().from(S.bets).where(and(inArray(S.bets.fixtureId, fx.map((f) => f.id)), isNull(S.bets.resolvedAt), eq(S.bets.void, false)));
      if (!openBets.length) await db.update(S.matchdays).set({ closedAt: new Date() }).where(eq(S.matchdays.number, m.number));
    }
    return;
  }
  const allCtx = await contextFor(db, m.number);
  const lg = await leagueMap(db);
  const userIds = (await participants(db, m.number, fx.map((f) => f.id))).filter((u) => lg.has(u));
  const stats = await statsFor(db, fresh.map((f) => f.id));
  const ps = { squad: {} as Record<string, number>, cards: {} as Record<string, number>, contributions: {} as Record<string, Record<string, number>>, notes: {} as Record<string, string[]> };
  for (const [leagueId, members] of byLeague(userIds, lg)) {
    const ctx = await forLeague(db, allCtx, m.number, leagueId, members);
    const p = scorePlayers({ users: members, ...ctx }, stats);
    Object.assign(ps.squad, p.squad); Object.assign(ps.cards, p.cards); Object.assign(ps.contributions, p.contributions); Object.assign(ps.notes, p.notes);
  }
  const quiniela = await quinielaFor(db, userIds, appliedNow, pending.length === 0);
  const existing = new Map((await db.select().from(S.matchdayScores).where(eq(S.matchdayScores.matchday, m.number))).map((r) => [r.userId, r]));
  const deltas = new Map<string, number>();
  for (const u of userIds) {
    const cur = existing.get(u);
    const pct = (cur?.detail as { pct?: number } | undefined)?.pct ?? 1;
    const squadAdd = round2((ps.squad[u] ?? 0) * pct);
    const cardsAdd = ps.cards[u] ?? 0;
    const next = {
      squad: round2((cur?.squad ?? 0) + squadAdd),
      cards: round2((cur?.cards ?? 0) + cardsAdd),
      bets: round2((cur?.bets ?? 0) + (bets[u] ?? 0)),
      quiniela: quiniela[u] ?? 0,
      ffp: cur?.ffp ?? 0,
    };
    const total = round2(next.squad + next.cards + next.bets + next.quiniela + next.ffp);
    const detail = {
      players: { ...((cur?.detail as { players?: Record<string, number> })?.players ?? {}), ...(ps.contributions[u] ?? {}) },
      notes: [...((cur?.detail as { notes?: string[] })?.notes ?? []), ...(ps.notes[u] ?? [])],
      pct,
    };
    deltas.set(u, round2(total - (cur?.total ?? 0)));
    await db
      .insert(S.matchdayScores)
      .values({ userId: u, matchday: m.number, ...next, total, detail })
      .onConflictDoUpdate({ target: [S.matchdayScores.userId, S.matchdayScores.matchday], set: { ...next, total, detail, updatedAt: new Date() } });
  }
  if (fresh.length) await db.update(S.fixtures).set({ appliedAt: new Date() }).where(inArray(S.fixtures.id, fresh.map((f) => f.id)));
  const t = await teamNames(db);
  const label = fresh.map((f) => `${t.get(f.homeId)?.short}–${t.get(f.awayId)?.short} ${f.homeScore}-${f.awayScore}`).join(", ");
  if (fresh.length) await activity(db, "late", `Jornada ${m.number}: sumados los puntos de ${label}`);
  await notifyUsers(db, {
    pref: "results",
    key: `late:${m.number}:${fresh.map((f) => f.id).sort().join(",") || "bets"}:${Date.now() - (Date.now() % HOUR)}`,
    // Only worth an email when it really moves you; small changes just show in the app.
    userIds: [...deltas].filter(([, d]) => Math.abs(d) >= 50).map(([u]) => u),
    build: (u) => ({
      subject: `Jornada ${m.number}: ajuste de ${fmt(deltas.get(u.id)!)} puntos`,
      title: "Puntos de un partido pendiente",
      preheader: label || "Apuestas resueltas",
      body: `${label ? `Se ha jugado ${esc(label)}, que pertenecía a la Jornada ${m.number}. ` : ""}Hemos recalculado tu jornada con la alineación que tenías cerrada: <b style="color:#fff">${fmt(deltas.get(u.id)!)} puntos</b>.`,
      cta: { label: "Ver detalle", href: `${appUrl()}/clasificacion` },
    }),
  });
  if (!pending.length) await db.update(S.matchdays).set({ closedAt: new Date() }).where(eq(S.matchdays.number, m.number));
  log(`late md ${m.number}: ${fresh.length} fixture(s)`);
}

async function remind(db: DB, m: typeof S.matchdays.$inferSelect, now: Date) {
  if (!m.cardsOpenAt || m.lockedAt) return;
  const t = m.cardsOpenAt.getTime() - now.getTime();
  if (t > 12 * HOUR || t < 20 * 60_000) return;
  const us = await activePlayers(db);
  const squads = await db.select().from(S.squadPlayers);
  const caps = new Set((await db.select().from(S.captains).where(eq(S.captains.matchday, m.number))).map((c) => c.userId));
  const fx = await db.select({ id: S.fixtures.id, kickoff: S.fixtures.kickoff, status: S.fixtures.status }).from(S.fixtures).where(eq(S.fixtures.matchday, m.number));
  const open = fx.filter((f) => f.status === "scheduled" && (!f.kickoff || f.kickoff > now)).map((f) => f.id);
  const q = open.length ? await db.select().from(S.quinielaPicks).where(inArray(S.quinielaPicks.fixtureId, open)) : [];
  await notifyUsers(db, {
    pref: "phases",
    key: `remind:${m.number}`,
    build: (u) => {
      const missing: string[] = [];
      const sq = squads.filter((s) => s.userId === u.id);
      if (sq.length < 16) missing.push("Completar tu plantilla");
      else if (!caps.has(u.id)) missing.push("Elegir capitán");
      const mine = q.filter((p) => p.userId === u.id).length;
      if (mine < open.length) missing.push(`Quiniela: ${open.length - mine} partido(s) sin pronóstico`);
      if (!missing.length) return null;
      return {
        subject: `Jornada ${m.number}: te queda poco para cerrar tu equipo`,
        title: "Últimas horas para preparar la jornada",
        preheader: `Cierre ${fmtWhen(m.cardsOpenAt)}`,
        body: `Tu equipo, capitán, quiniela y apuestas se bloquean el <b style="color:#fff">${esc(fmtWhen(m.cardsOpenAt))}</b>. Te falta:${rows(missing.map((x) => [x, ""]))}`,
        cta: { label: "Preparar la jornada", href: `${appUrl()}/` },
      };
    },
  });
}

async function announceScheduleChanges(db: DB, changes: ScheduleChange[], windowMoves: { matchday: number; from: Date | null; to: Date }[]) {
  const mds = new Map((await db.select().from(S.matchdays)).map((m) => [m.number, m]));
  const relevant = changes.filter((c) => c.kind !== "new" && !mds.get(c.matchday)?.closedAt);
  if (!relevant.length && !windowMoves.length) return;
  const t = await teamNames(db);
  const fx = new Map((await db.select().from(S.fixtures).where(inArray(S.fixtures.id, relevant.map((c) => c.fixtureId).concat(["-"])))).map((f) => [f.id, f]));
  const lines: [string, string][] = relevant.map((c) => {
    const f = fx.get(c.fixtureId)!;
    const name = `J${c.matchday} · ${t.get(f.homeId)?.name} – ${t.get(f.awayId)?.name}`;
    return [name, c.kind === "postponed" ? "Aplazado" : c.kind === "matchday" ? `Pasa a la jornada ${c.matchday}` : fmtWhen(c.to)];
  });
  for (const w of windowMoves) lines.push([`J${w.matchday} · nuevo cierre de alineaciones`, fmtWhen(w.to)]);
  for (const [a, b] of lines) await activity(db, "schedule", `${a}: ${b}`);
  // Moved fixtures are news for the feed; an email only when a closing time you
  // have to plan around changes (matchdays not locked yet).
  const lockMoves = windowMoves.filter((w) => !mds.get(w.matchday)?.lockedAt);
  if (!lockMoves.length) return;
  const key = `schedule:${lines.map((l) => l.join("=")).join("|")}`.slice(0, 400);
  await notifyUsers(db, {
    pref: "schedule",
    key,
    build: () => ({
      subject: lines.length === 1 ? `Cambio de horario: ${lines[0][0]}` : `${lines.length} cambios en el calendario`,
      title: "Cambios en el calendario",
      preheader: lines.map((l) => l[0]).join(" · "),
      body: `LaLiga ha movido partidos que te afectan:${rows(lines)}Los cierres de cada jornada ya están actualizados en la app. Los partidos que se jueguen fuera de su jornada puntúan con la alineación que tenías al cierre.`,
      cta: { label: "Ver el calendario", href: `${appUrl()}/jornada` },
    }),
  });
}

// ── When is a tick worth it ─────────────────────────────────────────────────

/**
 * Cheap check for the hourly scheduler: something is in play or about to change.
 * Matches started and not scored yet (incl. late ones), a matchday locked but
 * not resolved, a lock / card deadline already passed, or a reminder due soon.
 * Outside a matchday this is false and the hourly call returns straight away.
 */
export async function tickDue(db: DB, now = new Date()): Promise<string | null> {
  const t = now.getTime();
  const fx = await db
    .select({ id: S.fixtures.id, kickoff: S.fixtures.kickoff, status: S.fixtures.status, statsIngestedAt: S.fixtures.statsIngestedAt })
    .from(S.fixtures)
    .where(and(isNotNull(S.fixtures.kickoff), lt(S.fixtures.kickoff, now)));
  const pending = fx.filter(
    (f) => f.kickoff!.getTime() > t - 4 * 24 * HOUR && f.status !== "postponed" && f.status !== "canceled" && !(f.status === "finished" && f.statsIngestedAt),
  );
  if (pending.length) return `${pending.length} partido(s) por puntuar`;
  for (const m of await db.select().from(S.matchdays)) {
    if (m.closedAt) continue;
    if (m.lockedAt && !m.resolvedAt) return `J${m.number} por resolver`;
    if (!m.lockedAt && m.lockAt && m.lockAt <= now) return `J${m.number} por cerrar`;
    if (!m.packsDealtAt && m.cardsOpenAt && m.cardsOpenAt <= now) return `J${m.number} cartas`;
    if (!m.lockedAt && m.cardsOpenAt && m.cardsOpenAt.getTime() - t < 12 * HOUR && m.cardsOpenAt.getTime() > t) return `J${m.number} recordatorio`;
  }
  return null;
}

// ── The tick ────────────────────────────────────────────────────────────────

/**
 * One idempotent pass, safe to run every few minutes from any scheduler:
 * sync the schedule, pull box scores, then move each matchday forward
 * (deal cards → lock → resolve → late fixtures) and send the emails that go with it.
 */
export async function tick(db: DB, opts: { full?: boolean; now?: Date; skipSync?: boolean } = {}) {
  const now = opts.now ?? new Date();
  const lock = await kvGet<{ until: string }>(db, "tick_lock");
  if (lock && new Date(lock.until) > now) return { skipped: "locked" };
  await kvSet(db, "tick_lock", { until: new Date(now.getTime() + 4 * 60_000).toISOString() });
  const report: Record<string, unknown> = {};
  try {
    if (!opts.skipSync) {
      const lastRoster = await kvGet<{ at: string }>(db, "last_roster_sync");
      if (opts.full || !lastRoster || now.getTime() - new Date(lastRoster.at).getTime() > 3 * 24 * HOUR) {
        report.rosters = await syncRosters(db, { log });
        await kvSet(db, "last_roster_sync", { at: now.toISOString() });
      }
      report.photos = await syncPhotos(db, { limit: 120, log });
      await refreshOfficialRounds(db, { log });
      const lastFull = await kvGet<{ at: string }>(db, "last_full_sync");
      const full = opts.full || !lastFull || now.getTime() - new Date(lastFull.at).getTime() > 24 * HOUR;
      const s = await syncSchedule(db, { full, now, log });
      if (full) await kvSet(db, "last_full_sync", { at: now.toISOString() });
      report.schedule = { events: s.events, added: s.added, changes: s.changes.length };
      await announceScheduleChanges(db, s.changes, s.windowChanges);
      report.stats = await ingestStats(db, { log });
    }

    const mds = (await db.select().from(S.matchdays)).sort((a, b) => a.number - b.number);
    const open = editableMatchday(mds, now);
    if (open) await publishOfficialBets(db, open.number);
    for (const m of mds) {
      if (m.closedAt) continue;
      if (!m.lockedAt) {
        await remind(db, m, now);
        if (m.cardsOpenAt && now >= m.cardsOpenAt && !m.packsDealtAt) await openCards(db, m);
        if (m.lockAt && now >= m.lockAt) {
          if (!m.packsDealtAt) await db.update(S.matchdays).set({ packsDealtAt: now }).where(eq(S.matchdays.number, m.number));
          await lockMatchday(db, m);
          log(`locked md ${m.number}`);
        }
        continue;
      }
      if (!m.resolvedAt) {
        const fx = await db.select().from(S.fixtures).where(eq(S.fixtures.matchday, m.number));
        const end = m.windowEnd?.getTime() ?? 0;
        const main = fx.filter((f) => f.kickoff && f.status !== "postponed" && f.status !== "canceled" && f.kickoff.getTime() <= end + 3 * HOUR);
        const allIn = main.length > 0 && main.every((f) => f.status === "finished" && f.statsIngestedAt);
        const overdue = end > 0 && now.getTime() > end + RESOLVE_GRACE;
        if (allIn || overdue) await resolveMain(db, m);
        continue;
      }
      await applyLate(db, m);
    }
    report.ok = true;
  } finally {
    await kvSet(db, "tick_lock", { until: new Date(0).toISOString() });
  }
  return report;
}

export { lockMatchday, resolveMain, applyLate, openCards };
