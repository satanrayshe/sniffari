// Game logic on the server: maps, finished walks, streaks, leaderboard and
// the crowd map. No Devvit imports, so it runs in tests with a fake store.

import type {
  ArchiveEntry,
  DayStats,
  FinishResponse,
  LeaderRow,
  Me,
  MyWalk,
  ResultsResponse,
  StateResponse,
} from '../../shared/api.ts';
import { isDateString, msUntilNextWalk, utcDate } from '../../shared/dates.ts';
import { generatePuzzle } from '../../shared/generator.ts';
import { toPublic, type Puzzle } from '../../shared/puzzle.ts';
import { advanceStreak, liveStreak, type Streak } from '../../shared/streak.ts';
import { evaluateWalk } from '../../shared/walk.ts';
import { getDogName } from './dognames.ts';
import { K, KEEP_SECONDS, type Store } from './store.ts';

export type Player = { userId: string | null; username: string | null };
export type GameCtx = { store: Store; now: Date };

export class GameError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type WalkRecord = {
  path: number[];
  score: number;
  steps: number;
  secs: number | null;
  at: number;
  username: string;
};

const MAX_PATH = 400;

// ---------------------------------------------------------------- puzzles

function isPuzzle(v: unknown): v is Puzzle {
  if (typeof v !== 'object' || v === null) return false;
  return (
    Reflect.get(v, 'v') === 1 &&
    typeof Reflect.get(v, 'cells') === 'string' &&
    Array.isArray(Reflect.get(v, 'objects')) &&
    Array.isArray(Reflect.get(v, 'perfectRoute'))
  );
}

/** The map for a date, cached in Redis (it is deterministic, so the cache is only for speed). */
export async function loadPuzzle(store: Store, date: string): Promise<Puzzle> {
  const key = K.puzzle(date);
  const raw = await store.get(key);
  if (raw) {
    try {
      const v: unknown = JSON.parse(raw);
      if (isPuzzle(v) && v.date === date) return v;
    } catch {
      // fall through and rebuild
    }
  }
  const p = generatePuzzle(date);
  await store.set(key, JSON.stringify(p));
  await store.expire(key, KEEP_SECONDS + 10 * 24 * 3600);
  return p;
}

/** Which day a post plays: its post data, then the stored map, then today. */
export async function resolvePostDate(
  store: Store,
  postId: string | undefined,
  postData: unknown,
  now: Date,
): Promise<string> {
  const fromData = typeof postData === 'object' && postData !== null ? Reflect.get(postData, 'date') : undefined;
  if (isDateString(fromData)) return fromData;
  if (postId) {
    const stored = await store.hGet(K.postDates, postId);
    if (isDateString(stored)) return stored;
  }
  return utcDate(now);
}

// ---------------------------------------------------------------- players

async function readUser(
  store: Store,
  userId: string,
): Promise<{ streak: Streak; walks: number; perfects: number; flair: boolean }> {
  const h = await store.hGetAll(K.user(userId));
  const last = h.last && isDateString(h.last) ? h.last : null;
  return {
    streak: { current: Number(h.streak) || 0, best: Number(h.best) || 0, last },
    walks: Number(h.walks) || 0,
    perfects: Number(h.perfects) || 0,
    flair: h.flair === '1',
  };
}

/** The user flair text for a streak. */
export function flairText(streak: number): string {
  return streak > 0 ? `Sniffari: ${streak}-day streak` : 'Sniffari walker';
}

export async function setFlairPreference(store: Store, userId: string, on: boolean): Promise<void> {
  await store.hSet(K.user(userId), { flair: on ? '1' : '0' });
  await store.expire(K.user(userId), KEEP_SECONDS);
}

async function meFor(ctx: GameCtx, player: Player): Promise<Me> {
  if (!player.userId) {
    return { loggedIn: false, username: null, streak: 0, best: 0, walks: 0, perfects: 0, flair: false };
  }
  const u = await readUser(ctx.store, player.userId);
  return {
    loggedIn: true,
    username: player.username,
    streak: liveStreak(u.streak, utcDate(ctx.now)),
    best: u.streak.best,
    walks: u.walks,
    perfects: u.perfects,
    flair: u.flair,
  };
}

function parseRecord(raw: string | undefined): WalkRecord | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const path: unknown = Reflect.get(v, 'path');
    if (!Array.isArray(path)) return null;
    const secs: unknown = Reflect.get(v, 'secs');
    return {
      path: path.map(Number),
      score: Number(Reflect.get(v, 'score')) || 0,
      steps: Number(Reflect.get(v, 'steps')) || 0,
      secs: typeof secs === 'number' ? secs : null,
      at: Number(Reflect.get(v, 'at')) || 0,
      username: String(Reflect.get(v, 'username') ?? ''),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- ranking

/** Higher is better: score, then fewer steps, then faster. */
export function rankScore(score: number, steps: number, secs: number | null): number {
  const t = Math.min(Math.max(secs ?? 9999, 0), 9999);
  return score * 10_000_000 + Math.max(0, 200 - steps) * 10_000 + (9999 - t);
}

export function decodeRank(v: number): { score: number; steps: number; secs: number | null } {
  const score = Math.floor(v / 10_000_000);
  const rest = v - score * 10_000_000;
  const steps = 200 - Math.floor(rest / 10_000);
  const t = 9999 - (rest % 10_000);
  return { score, steps, secs: t >= 9999 ? null : t };
}

async function rankOf(store: Store, date: string, username: string): Promise<number | null> {
  const r = await store.zRank(K.board(date), username);
  if (r === undefined) return null;
  const n = await store.zCard(K.board(date));
  return n - r;
}

async function dayStats(store: Store, date: string): Promise<DayStats> {
  const h = await store.hGetAll(K.stats(date));
  const walkers = Number(h.walkers) || 0;
  const points = Number(h.points) || 0;
  return {
    walkers,
    perfect: Number(h.perfect) || 0,
    average: walkers > 0 ? Math.round((points / walkers) * 10) / 10 : 0,
    firstPerfect: h.firstPerfect ?? null,
  };
}

function myWalk(rec: WalkRecord, par: number, rank: number | null): MyWalk {
  return { path: rec.path, score: rec.score, steps: rec.steps, secs: rec.secs, perfect: rec.score >= par, rank };
}

// ---------------------------------------------------------------- endpoints

export async function getState(ctx: GameCtx, date: string, player: Player): Promise<StateResponse> {
  const puzzle = await loadPuzzle(ctx.store, date);
  const today = utcDate(ctx.now);
  let mine: MyWalk | null = null;
  if (player.userId) {
    const rec = parseRecord(await ctx.store.hGet(K.walks(date), player.userId));
    if (rec) mine = myWalk(rec, puzzle.par, await rankOf(ctx.store, date, rec.username));
  }
  return {
    type: 'state',
    puzzle: toPublic(puzzle),
    today,
    isToday: date === today,
    now: ctx.now.getTime(),
    nextWalkAt: ctx.now.getTime() + msUntilNextWalk(ctx.now),
    me: await meFor(ctx, player),
    mine,
    stats: await dayStats(ctx.store, date),
    dog: await getDogName(ctx.store, date),
  };
}

/** Remembers when a player first stepped, for the leaderboard tie-break. */
export async function markStart(ctx: GameCtx, date: string, player: Player): Promise<void> {
  if (!player.userId) return;
  const key = K.started(date);
  const added = await ctx.store.hSetNX(key, player.userId, String(ctx.now.getTime()));
  if (added === 1) await ctx.store.expire(key, KEEP_SECONDS);
}

function readPath(body: unknown): number[] {
  const raw: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'path') : undefined;
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > MAX_PATH) {
    throw new GameError('That walk is not complete.');
  }
  const path = raw.map((x) => (typeof x === 'number' ? x : NaN));
  if (!path.every((x) => Number.isInteger(x) && x >= 0)) throw new GameError('That walk is not valid.');
  return path;
}

export async function finishWalk(ctx: GameCtx, date: string, player: Player, body: unknown): Promise<FinishResponse> {
  if (!player.userId || !player.username) throw new GameError('Log in to save your walk.', 401);
  const { store } = ctx;
  const puzzle = await loadPuzzle(store, date);
  const path = readPath(body);
  const result = evaluateWalk(puzzle, path);
  if (!result.ok) throw new GameError(result.problem ?? 'That walk breaks a rule.');
  if (!result.atHome) throw new GameError('Finish on the doormat to end the walk.');

  const existing = parseRecord(await store.hGet(K.walks(date), player.userId));
  if (existing) {
    return {
      type: 'finish',
      recorded: false,
      mine: myWalk(existing, puzzle.par, await rankOf(store, date, existing.username)),
      me: await meFor(ctx, player),
      stats: await dayStats(store, date),
    };
  }

  const startedRaw = await store.hGet(K.started(date), player.userId);
  const started = startedRaw ? Number(startedRaw) : NaN;
  const secs = Number.isFinite(started) ? Math.max(1, Math.round((ctx.now.getTime() - started) / 1000)) : null;
  const rec: WalkRecord = {
    path,
    score: result.score,
    steps: result.steps,
    secs,
    at: ctx.now.getTime(),
    username: player.username,
  };
  // hSetNX makes a double tap (or two tabs) count once.
  const first = await store.hSetNX(K.walks(date), player.userId, JSON.stringify(rec));
  if (first !== 1) {
    const won = parseRecord(await store.hGet(K.walks(date), player.userId)) ?? rec;
    return {
      type: 'finish',
      recorded: false,
      mine: myWalk(won, puzzle.par, await rankOf(store, date, won.username)),
      me: await meFor(ctx, player),
      stats: await dayStats(store, date),
    };
  }

  const perfect = result.score >= puzzle.par;
  await store.zAdd(K.board(date), { member: player.username, score: rankScore(result.score, result.steps, secs) });
  await store.hIncrBy(K.stats(date), 'walkers', 1);
  await store.hIncrBy(K.stats(date), 'points', result.score);
  if (perfect) {
    await store.hIncrBy(K.stats(date), 'perfect', 1);
    await store.hSetNX(K.stats(date), 'firstPerfect', player.username);
  }
  await store.hIncrBy(K.hist(date), String(result.score), 1);
  for (const cell of new Set(path)) await store.hIncrBy(K.heat(date), String(cell), 1);
  for (const idx of result.sniffed) await store.hIncrBy(K.sniffs(date), String(idx), 1);
  for (const key of [K.walks(date), K.board(date), K.stats(date), K.hist(date), K.heat(date), K.sniffs(date)]) {
    await store.expire(key, KEEP_SECONDS);
  }

  // Streak and totals. Only today's walk moves the streak.
  const userKey = K.user(player.userId);
  const u = await readUser(store, player.userId);
  const streak = date === utcDate(ctx.now) ? advanceStreak(u.streak, date) : u.streak;
  await store.hSet(userKey, {
    streak: String(streak.current),
    best: String(streak.best),
    last: streak.last ?? '',
    walks: String(u.walks + 1),
    perfects: String(u.perfects + (perfect ? 1 : 0)),
  });
  await store.expire(userKey, KEEP_SECONDS);

  return {
    type: 'finish',
    recorded: true,
    mine: myWalk(rec, puzzle.par, await rankOf(store, date, player.username)),
    me: await meFor(ctx, player),
    stats: await dayStats(store, date),
  };
}

export async function getResults(
  ctx: GameCtx,
  date: string,
  player: Player,
  opts: { reveal: boolean },
): Promise<ResultsResponse> {
  const { store } = ctx;
  const puzzle = await loadPuzzle(store, date);
  const top = await store.zRange(K.board(date), 0, 9, { by: 'rank', reverse: true });
  const leaderboard: LeaderRow[] = top.map((row, i) => ({
    rank: i + 1,
    username: row.member,
    ...decodeRank(row.score),
    me: row.member === player.username,
  }));
  const myRank = player.username ? await rankOf(store, date, player.username) : null;
  const finished = player.userId ? Boolean(await store.hGet(K.walks(date), player.userId)) : false;

  const heatRaw = await store.hGetAll(K.heat(date));
  const heat = new Array<number>(puzzle.size * puzzle.size).fill(0);
  for (const [cell, n] of Object.entries(heatRaw)) {
    const i = Number(cell);
    if (Number.isInteger(i) && i >= 0 && i < heat.length) heat[i] = Number(n) || 0;
  }
  const sniffRaw = await store.hGetAll(K.sniffs(date));
  const sniffs = puzzle.objects.map((_, i) => Number(sniffRaw[String(i)]) || 0);
  const histogram = await store.hGetAll(K.hist(date));
  const stats = await dayStats(store, date);

  return {
    type: 'results',
    walkers: stats.walkers,
    leaderboard,
    myRank,
    histogram: Object.fromEntries(Object.entries(histogram).map(([k, v]) => [k, Number(v) || 0])),
    heat,
    sniffs,
    perfectRoute: finished || opts.reveal ? puzzle.perfectRoute : null,
    stats,
  };
}

/** The finished walk of a player, for the share comment. */
export async function readWalk(store: Store, date: string, userId: string): Promise<{ score: number; steps: number } | null> {
  const rec = parseRecord(await store.hGet(K.walks(date), userId));
  return rec ? { score: rec.score, steps: rec.steps } : null;
}

export async function streakFor(ctx: GameCtx, userId: string): Promise<number> {
  const u = await readUser(ctx.store, userId);
  return liveStreak(u.streak, utcDate(ctx.now));
}

/** The most recent days that have a post, newest first, for the "earlier walks" list. */
export async function getArchive(ctx: GameCtx, player: Player, limit = 7): Promise<ArchiveEntry[]> {
  const days = await ctx.store.zRange(K.days, 0, limit - 1, { by: 'rank', reverse: true });
  const out: ArchiveEntry[] = [];
  for (const { member: date } of days) {
    if (!isDateString(date)) continue;
    const postId = await ctx.store.get(K.dayPost(date));
    if (!postId) continue;
    const p = await loadPuzzle(ctx.store, date);
    const walked = player.userId ? Boolean(await ctx.store.hGet(K.walks(date), player.userId)) : false;
    out.push({ date, number: p.number, title: p.title, postId, walked });
  }
  return out;
}
