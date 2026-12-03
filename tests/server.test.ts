import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  GameError,
  decodeRank,
  finishWalk,
  flairText,
  getArchive,
  getResults,
  getState,
  loadPuzzle,
  markStart,
  rankScore,
  resolvePostDate,
  setFlairPreference,
  type GameCtx,
} from '../src/server/core/game.ts';
import { RESULTS_COMMENT, fallbackText, postDay, postTitle, resultsRoot, type RedditPort } from '../src/server/core/posts.ts';
import { K } from '../src/server/core/store.ts';
import { generatePuzzle } from '../src/shared/generator.ts';
import { evaluateWalk, shortestRoute } from '../src/shared/walk.ts';
import { FakeStore } from './fake-store.ts';

const DATE = '2026-12-03';
const at = (iso: string): Date => new Date(iso);
const ctxAt = (store: FakeStore, iso: string): GameCtx => ({ store, now: at(iso) });
const alice = { userId: 't2_alice', username: 'alice' };
const bob = { userId: 't2_bob', username: 'bob' };
const carol = { userId: 't2_carol', username: 'carol' };

/** A short legal walk: out to the nearest open square and straight back. */
function shortWalk(date = DATE): number[] {
  const p = generatePuzzle(date);
  for (let cell = 0; cell < p.cells.length; cell++) {
    if (cell === p.home || p.cells[cell] !== '.') continue;
    const out = shortestRoute(p, p.home, cell, 4);
    const back = shortestRoute(p, cell, p.home, 4);
    if (out && back) return [p.home, ...out, ...back];
  }
  throw new Error('no short walk');
}

test('rank scores order by score, then fewer steps, then faster, and decode back', () => {
  assert.ok(rankScore(20, 30, 500) > rankScore(19, 10, 5));
  assert.ok(rankScore(20, 20, 500) > rankScore(20, 22, 5));
  assert.ok(rankScore(20, 20, 50) > rankScore(20, 20, 51));
  assert.ok(rankScore(20, 20, null) < rankScore(20, 20, 9000));
  assert.deepEqual(decodeRank(rankScore(17, 23, 95)), { score: 17, steps: 23, secs: 95 });
  assert.deepEqual(decodeRank(rankScore(17, 23, null)), { score: 17, steps: 23, secs: null });
});

test('the cached map matches the generator, and post dates resolve', async () => {
  const store = new FakeStore();
  const p = await loadPuzzle(store, DATE);
  assert.deepEqual(p, generatePuzzle(DATE));
  assert.ok(store.strings.has(K.puzzle(DATE)));
  assert.deepEqual(await loadPuzzle(store, DATE), p, 'second load comes from the cache');

  await store.hSet(K.postDates, { t3_x: '2026-12-01' });
  assert.equal(await resolvePostDate(store, 't3_y', { date: '2026-12-02' }, at('2026-12-05T10:00:00Z')), '2026-12-02');
  assert.equal(await resolvePostDate(store, 't3_x', undefined, at('2026-12-05T10:00:00Z')), '2026-12-01');
  assert.equal(await resolvePostDate(store, undefined, { date: 'nope' }, at('2026-12-05T10:00:00Z')), '2026-12-05');
});

test('state for a logged-out player never includes the perfect route', async () => {
  const store = new FakeStore();
  const s = await getState(ctxAt(store, `${DATE}T08:00:00Z`), DATE, { userId: null, username: null });
  assert.equal(s.me.loggedIn, false);
  assert.equal(s.mine, null);
  assert.equal(s.isToday, true);
  assert.equal('perfectRoute' in s.puzzle, false);
  assert.equal(s.nextWalkAt - s.now, 16 * 3600 * 1000);
});

test('finishing records the walk once, with time, rank, stats and streak', async () => {
  const store = new FakeStore();
  const p = await loadPuzzle(store, DATE);
  await markStart(ctxAt(store, `${DATE}T08:00:00Z`), DATE, alice);
  await markStart(ctxAt(store, `${DATE}T08:00:30Z`), DATE, alice); // later start does not reset the clock

  const res = await finishWalk(ctxAt(store, `${DATE}T08:01:40Z`), DATE, alice, { path: p.perfectRoute });
  assert.equal(res.recorded, true);
  assert.equal(res.mine.score, p.par);
  assert.equal(res.mine.perfect, true);
  assert.equal(res.mine.secs, 100);
  assert.equal(res.mine.rank, 1);
  assert.equal(res.me.streak, 1);
  assert.equal(res.stats.walkers, 1);
  assert.equal(res.stats.perfect, 1);
  assert.equal(res.stats.firstPerfect, 'alice');

  // A second finish (another tab, a double tap) does not replace the first.
  const again = await finishWalk(ctxAt(store, `${DATE}T09:00:00Z`), DATE, alice, { path: shortWalk() });
  assert.equal(again.recorded, false);
  assert.equal(again.mine.score, p.par);
  assert.equal(again.stats.walkers, 1);

  // Keys holding player data expire.
  for (const key of [K.walks(DATE), K.board(DATE), K.user(alice.userId), K.started(DATE)]) {
    assert.ok(store.expiries.has(key), `${key} expires`);
  }
});

test('finishing rejects logged-out players and broken walks', async () => {
  const store = new FakeStore();
  const p = await loadPuzzle(store, DATE);
  const ctx = ctxAt(store, `${DATE}T08:00:00Z`);
  await assert.rejects(finishWalk(ctx, DATE, { userId: null, username: null }, { path: p.perfectRoute }), (e: unknown) => {
    return e instanceof GameError && e.status === 401;
  });
  await assert.rejects(finishWalk(ctx, DATE, alice, { path: 'nope' }), GameError);
  await assert.rejects(finishWalk(ctx, DATE, alice, { path: [p.home] }), GameError);
  const notHome = p.perfectRoute.slice(0, 3);
  await assert.rejects(finishWalk(ctx, DATE, alice, { path: notHome }), /doormat/);
  const tooLong = [...p.perfectRoute, ...p.perfectRoute.slice(1), ...p.perfectRoute.slice(1)];
  assert.equal(evaluateWalk(p, tooLong).ok, false);
  await assert.rejects(finishWalk(ctx, DATE, alice, { path: tooLong }), /leash/);
  assert.equal(store.hashes.get(K.walks(DATE))?.size ?? 0, 0, 'nothing was recorded');
});

test('leaderboard, crowd heat, sniff counts and the perfect-route reveal', async () => {
  const store = new FakeStore();
  const p = await loadPuzzle(store, DATE);
  const ctx = ctxAt(store, `${DATE}T12:00:00Z`);
  const short = shortWalk();
  await finishWalk(ctx, DATE, bob, { path: short });
  await finishWalk(ctx, DATE, alice, { path: p.perfectRoute });

  const before = await getResults(ctx, DATE, carol, { reveal: false });
  assert.equal(before.perfectRoute, null, 'no reveal before you finish');
  assert.equal(before.walkers, 2);
  assert.deepEqual(
    before.leaderboard.map((r) => r.username),
    ['alice', 'bob'],
  );
  assert.equal(before.leaderboard[0]?.score, p.par);
  assert.equal(before.heat[p.home], 2, 'both dogs stood on the doormat');
  assert.equal(before.histogram[String(p.par)], 1);
  const sniffedByAlice = evaluateWalk(p, p.perfectRoute).sniffed;
  for (const i of sniffedByAlice) assert.ok((before.sniffs[i] ?? 0) >= 1);

  const mine = await getResults(ctx, DATE, alice, { reveal: false });
  assert.deepEqual(mine.perfectRoute, p.perfectRoute, 'revealed after finishing');
  assert.equal(mine.myRank, 1);
  assert.equal(mine.leaderboard[0]?.me, true);
  const guest = await getResults(ctx, DATE, { userId: null, username: null }, { reveal: true });
  assert.ok(guest.perfectRoute, 'a guest who finished locally can see it');
});

test('streaks: consecutive days count, earlier walks do not', async () => {
  const store = new FakeStore();
  const d1 = '2026-12-03';
  const d2 = '2026-12-04';
  const d4 = '2026-12-06';
  await finishWalk(ctxAt(store, `${d1}T10:00:00Z`), d1, alice, { path: shortWalk(d1) });
  const r2 = await finishWalk(ctxAt(store, `${d2}T10:00:00Z`), d2, alice, { path: shortWalk(d2) });
  assert.equal(r2.me.streak, 2);
  // Playing an old post on day 4 does not extend or rescue the streak.
  const old = await finishWalk(ctxAt(store, `${d4}T10:00:00Z`), '2026-12-05', alice, { path: shortWalk('2026-12-05') });
  assert.equal(old.me.streak, 0, 'the streak lapsed on the 5th');
  assert.equal(old.me.best, 2);
  const r4 = await finishWalk(ctxAt(store, `${d4}T11:00:00Z`), d4, alice, { path: shortWalk(d4) });
  assert.equal(r4.me.streak, 1);
  assert.equal(r4.me.walks, 4);
});

function fakePort(): RedditPort & { posts: string[]; comments: string[]; failNext: boolean } {
  const port = {
    posts: [] as string[],
    comments: [] as string[],
    failNext: false,
    async createPost(input: { title: string }) {
      if (port.failNext) {
        port.failNext = false;
        throw new Error('reddit is down');
      }
      port.posts.push(input.title);
      return `t3_p${port.posts.length}`;
    },
    async pinResultsComment(postId: string, text: string) {
      port.comments.push(`${postId}:${text}`);
      return `t1_c${port.comments.length}`;
    },
  };
  return port;
}

test('daily posts: once per day, with a pinned results comment; retry after a failure', async () => {
  const store = new FakeStore();
  const port = fakePort();
  const first = await postDay(store, port, DATE, { force: false });
  assert.deepEqual(first, { postId: 't3_p1', created: true });
  const again = await postDay(store, port, DATE, { force: false });
  assert.deepEqual(again, { postId: 't3_p1', created: false });
  assert.equal(port.posts.length, 1);
  assert.equal(await store.hGet(K.roots, 't3_p1'), 't1_c1');
  assert.equal(await store.hGet(K.postDates, 't3_p1'), DATE);
  assert.match(port.posts[0] ?? '', /^Sniffari #3: Thursday by the river$/);
  assert.ok(port.comments[0]?.endsWith(RESULTS_COMMENT));

  // A forced extra post shares the day but keeps the first as the day's post.
  const extra = await postDay(store, port, DATE, { force: true });
  assert.equal(extra.postId, 't3_p2');
  assert.equal(await store.get(K.dayPost(DATE)), 't3_p1');

  // If Reddit fails, the lock is released so the next run can post.
  const next = '2026-12-04';
  port.failNext = true;
  await assert.rejects(postDay(store, port, next, { force: false }));
  const retry = await postDay(store, port, next, { force: false });
  assert.equal(retry.created, true);
});

test('the results thread is created on demand if it is missing', async () => {
  const store = new FakeStore();
  const port = fakePort();
  const id = await resultsRoot(store, port, 't3_old');
  assert.equal(id, 't1_c1');
  assert.equal(await resultsRoot(store, port, 't3_old'), 't1_c1', 'reused, not duplicated');
  assert.equal(port.comments.length, 1);
});

test('post text tells old-Reddit readers what the game is', () => {
  const p = generatePuzzle(DATE);
  assert.equal(postTitle(p), `Sniffari #${p.number}: ${p.title}`);
  const text = fallbackText(p, { name: 'Biscuit', by: 'alice', source: 'comment' });
  assert.match(text, /Today's dog is Biscuit \(named by u\/alice\)/);
  assert.match(text, /Name tomorrow's dog/);
  assert.match(text, new RegExp(`${p.leash}-step leash`));
  assert.match(text, /reddit\.com to play/);
});

test('streak flair is opt-in and remembered', async () => {
  const store = new FakeStore();
  const ctx = ctxAt(store, `${DATE}T10:00:00Z`);
  const before = await getState(ctx, DATE, alice);
  assert.equal(before.me.flair, false, 'off until the player turns it on');
  await setFlairPreference(store, alice.userId, true);
  const res = await finishWalk(ctx, DATE, alice, { path: shortWalk() });
  assert.equal(res.me.flair, true);
  assert.equal(flairText(res.me.streak), 'Sniffari: 1-day streak');
  assert.equal(flairText(0), 'Sniffari walker');
  await setFlairPreference(store, alice.userId, false);
  assert.equal((await getState(ctx, DATE, alice)).me.flair, false);
});

test('earlier walks list the newest days first and mark the ones you walked', async () => {
  const store = new FakeStore();
  const port = fakePort();
  for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) await postDay(store, port, d, { force: false });
  await finishWalk(ctxAt(store, '2026-12-02T10:00:00Z'), '2026-12-02', alice, { path: shortWalk('2026-12-02') });
  const list = await getArchive(ctxAt(store, '2026-12-03T10:00:00Z'), alice);
  assert.deepEqual(
    list.map((w) => [w.number, w.walked]),
    [
      [3, false],
      [2, true],
      [1, false],
    ],
  );
  assert.equal(list[0]?.postId, 't3_p3');
});
