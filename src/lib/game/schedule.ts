/**
 * Schedule rules. Real calendars move: kickoffs get re-timed, games are
 * postponed (sometimes without a new date), matchdays are split around cup
 * or European commitments, and the occasional game is brought forward. All of
 * that is handled from the fixture data alone:
 *
 *  - Every matchday has a **main block**: the densest 5-day run of its
 *    fixtures. Phase times hang off the block's first kickoff
 *    (cards open −6 h, lock −2 h), recomputed on every sync until the lock
 *    actually happens, then frozen.
 *  - Fixtures **before** the block (brought forward) or **after** it
 *    (postponed / split) still belong to the matchday. Picks on them lock at
 *    their own kickoff, and their players lock individually once they kick off.
 *  - The matchday **resolves** once every main-block fixture is final. Late
 *    fixtures are scored against the same frozen lineup whenever they finish,
 *    and added to that matchday as an adjustment (with an email).
 */

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const BLOCK_SPAN = 5 * DAY;
export const CARDS_BEFORE = 6 * HOUR;
export const LOCK_BEFORE = 2 * HOUR;
/** If a main-block fixture never reports a result, resolve anyway this long after the block. */
export const RESOLVE_GRACE = 36 * HOUR;

export type SchedFixture = {
  id: string;
  matchday: number;
  homeId: string;
  awayId: string;
  kickoff: Date | null;
  status: string;
};

export type Window = {
  windowStart: Date;
  windowEnd: Date;
  cardsOpenAt: Date;
  lockAt: Date;
  early: string[];
  late: string[];
  main: string[];
};

export function isDated(f: SchedFixture) {
  return f.kickoff != null && f.status !== "postponed" && f.status !== "canceled";
}

/** Densest 5-day block of a matchday's dated fixtures. Null if nothing is dated. */
export function computeWindow(fx: SchedFixture[]): Window | null {
  const dated = fx.filter(isDated).sort((a, b) => a.kickoff!.getTime() - b.kickoff!.getTime());
  if (!dated.length) return null;
  let best = 0;
  let bestCount = 0;
  for (let i = 0; i < dated.length; i++) {
    const limit = dated[i].kickoff!.getTime() + BLOCK_SPAN;
    let c = 0;
    for (let j = i; j < dated.length && dated[j].kickoff!.getTime() <= limit; j++) c++;
    if (c > bestCount) {
      bestCount = c;
      best = i;
    }
  }
  const start = dated[best].kickoff!;
  const end = dated[best + bestCount - 1].kickoff!;
  const main = dated.slice(best, best + bestCount).map((f) => f.id);
  const early = dated.slice(0, best).map((f) => f.id);
  const mainSet = new Set(main);
  const earlySet = new Set(early);
  const late = fx.filter((f) => !mainSet.has(f.id) && !earlySet.has(f.id)).map((f) => f.id);
  return {
    windowStart: start,
    windowEnd: end,
    cardsOpenAt: new Date(start.getTime() - CARDS_BEFORE),
    lockAt: new Date(start.getTime() - LOCK_BEFORE),
    main,
    early,
    late,
  };
}

/**
 * Assign matchday numbers to fixtures that don't have one, in kickoff order:
 * the lowest matchday in which neither club has a fixture yet. A game
 * postponed from jornada 10 and played in March still lands in 10, because
 * both clubs have that slot free. Existing assignments are never changed (the
 * admin can move a fixture by hand).
 */
export function assignMatchdays(
  existing: { homeId: string; awayId: string; matchday: number }[],
  incoming: { id: string; homeId: string; awayId: string; kickoff: Date | null }[],
  maxMatchday = 38,
): Map<string, number> {
  const used = new Map<string, Set<number>>();
  const mark = (team: string, md: number) => {
    if (!used.has(team)) used.set(team, new Set());
    used.get(team)!.add(md);
  };
  for (const f of existing) {
    mark(f.homeId, f.matchday);
    mark(f.awayId, f.matchday);
  }
  const out = new Map<string, number>();
  const sorted = [...incoming].sort(
    (a, b) => (a.kickoff?.getTime() ?? Infinity) - (b.kickoff?.getTime() ?? Infinity),
  );
  for (const f of sorted) {
    const h = used.get(f.homeId) ?? new Set<number>();
    const a = used.get(f.awayId) ?? new Set<number>();
    let md = 1;
    while ((h.has(md) || a.has(md)) && md < maxMatchday) md++;
    out.set(f.id, md);
    mark(f.homeId, md);
    mark(f.awayId, md);
  }
  return out;
}

export type Phase = "manage" | "cards" | "live" | "done";

export type MatchdayTimes = {
  number: number;
  cardsOpenAt: Date | null;
  lockAt: Date | null;
  lockedAt: Date | null;
  resolvedAt: Date | null;
  closedAt?: Date | null;
};

export function phaseOf(md: MatchdayTimes, now: Date): Phase {
  if (md.resolvedAt) return "done";
  if (md.lockedAt || (md.lockAt && now >= md.lockAt)) return "live";
  if (md.cardsOpenAt && now >= md.cardsOpenAt) return "cards";
  return "manage";
}

/**
 * The matchday the manager is preparing: the first one that hasn't locked.
 * Team, captain, Quiniela and bets edits target it.
 */
export function editableMatchday<T extends MatchdayTimes>(mds: T[], now: Date): T | null {
  const sorted = [...mds].sort((a, b) => a.number - b.number);
  return sorted.find((m) => !m.resolvedAt && phaseOf(m, now) !== "live") ?? null;
}

/** The matchday being played right now (locked, not yet resolved), if any. */
export function liveMatchday<T extends MatchdayTimes>(mds: T[], now: Date): T | null {
  const sorted = [...mds].sort((a, b) => a.number - b.number);
  return sorted.find((m) => phaseOf(m, now) === "live") ?? null;
}

/** Five-minute buffer before each boundary, reserved for the cron to do its work. */
export const BUFFER = 5 * 60_000;

export function canEditTeam(md: MatchdayTimes | null, now: Date) {
  if (!md) return true; // between seasons / nothing scheduled
  if (!md.cardsOpenAt) return true;
  return now.getTime() < md.cardsOpenAt.getTime() - BUFFER && !md.lockedAt;
}

export function canPlayCards(md: MatchdayTimes | null, now: Date) {
  if (!md || !md.cardsOpenAt || !md.lockAt || md.lockedAt) return false;
  return now >= md.cardsOpenAt && now.getTime() < md.lockAt.getTime() - BUFFER;
}

/** A Quiniela / bet pick on a fixture is open in the manage phase and before that fixture kicks off. */
export function canPick(md: MatchdayTimes | null, kickoff: Date | null, now: Date) {
  if (!canEditTeam(md, now)) return false;
  return !kickoff || now < kickoff;
}
