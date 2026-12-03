import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, dayDiff, formatShort, isDateString, msUntilNextWalk, utcDate, walkNumber, weekdayName } from '../src/shared/dates.ts';
import { areAdjacent, neighbours, sniffTable, type MapCore } from '../src/shared/puzzle.ts';
import { createRng, hashString } from '../src/shared/rng.ts';
import { formatSecs, rating, shareText } from '../src/shared/share.ts';
import { advanceStreak, liveStreak, EMPTY_STREAK } from '../src/shared/streak.ts';
import { canStep, evaluateWalk, routeCost, routeTo, shortestRoute, stepsHome } from '../src/shared/walk.ts';

// A 4x4 map:
//   row 0:  .  o  .  .        o = tree (2)   at cell 1
//   row 1:  .  H  ~  o        o = cart (5)   at cell 7, ~ = mud at cell 6
//   row 2:  .  #  .  .
//   row 3:  o  .  .  .        o = bench (1)  at cell 12
const MAP: MapCore = {
  size: 4,
  cells: '.o..' + '.H~o' + '.#..' + 'o...',
  objects: [
    { cell: 1, kind: 'tree' },
    { cell: 7, kind: 'cart' },
    { cell: 12, kind: 'bench' },
  ],
  home: 5,
  leash: 12,
};

test('dates: parsing, arithmetic and numbering', () => {
  assert.equal(isDateString('2026-12-03'), true);
  assert.equal(isDateString('2026-02-30'), false);
  assert.equal(isDateString('3 Dec'), false);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(dayDiff('2026-12-01', '2026-12-08'), 7);
  assert.equal(walkNumber('2026-12-01'), 1);
  assert.equal(walkNumber('2026-12-07'), 7);
  assert.equal(weekdayName('2026-12-03'), 'Thursday');
  assert.equal(formatShort('2026-12-03'), 'Thu 3 Dec');
  assert.equal(utcDate(new Date('2026-12-03T23:59:59Z')), '2026-12-03');
  assert.equal(msUntilNextWalk(new Date('2026-12-03T23:00:00Z')), 3_600_000);
});

test('rng: same seed, same numbers', () => {
  const a = createRng(hashString('sniffari:2026-12-03'));
  const b = createRng(hashString('sniffari:2026-12-03'));
  const c = createRng(hashString('sniffari:2026-12-04'));
  const xs = Array.from({ length: 5 }, () => a.next());
  assert.deepEqual(xs, Array.from({ length: 5 }, () => b.next()));
  assert.notDeepEqual(xs, Array.from({ length: 5 }, () => c.next()));
  for (let i = 0; i < 200; i++) {
    const n = a.int(3, 7);
    assert.ok(n >= 3 && n <= 7 && Number.isInteger(n));
  }
});

test('grid helpers', () => {
  assert.deepEqual(neighbours(4, 0), [1, 4]);
  assert.deepEqual(neighbours(4, 5), [1, 6, 9, 4]);
  assert.equal(areAdjacent(4, 3, 4), false, 'row wrap is not adjacent');
  assert.equal(areAdjacent(4, 5, 9), true);
  const table = sniffTable(MAP);
  assert.deepEqual(table[0], [0], 'cell 0 touches the tree');
  assert.deepEqual(table[6], [1], 'the mud touches the cart');
  assert.deepEqual(table[5], [0], 'the doormat touches the tree');
});

test('walk: scoring, mud and the doormat', () => {
  // Home -> mud (2 steps, sniffs tree + cart) -> back home.
  const r = evaluateWalk(MAP, [5, 6, 5]);
  assert.equal(r.ok, true);
  assert.equal(r.steps, 3, 'mud costs 2, the doormat 1');
  assert.equal(r.score, 7);
  assert.deepEqual(r.sniffed.sort(), [0, 1]);
  assert.equal(r.atHome, true);

  const away = evaluateWalk(MAP, [5, 4, 8, 12]);
  assert.equal(away.ok, false, 'cell 12 is a bench and cannot be walked on');

  const out = evaluateWalk(MAP, [5, 4, 8]);
  assert.equal(out.ok, true);
  assert.equal(out.atHome, false);
  assert.equal(out.score, 2 + 1, 'the tree from the doormat, the bench from cell 8');
});

test('walk: rejects broken paths', () => {
  assert.equal(evaluateWalk(MAP, []).ok, false);
  assert.equal(evaluateWalk(MAP, [4, 5]).ok, false, 'must start on the doormat');
  assert.equal(evaluateWalk(MAP, [5, 7]).ok, false, 'no jumping');
  assert.equal(evaluateWalk(MAP, [5, 9]).ok, false, 'no walking into a house');
  const long = [5];
  for (let i = 0; i < 8; i++) long.push(i % 2 === 0 ? 4 : 5);
  long.push(4, 5, 4, 5, 4, 5);
  const r = evaluateWalk(MAP, long);
  assert.equal(r.ok, false);
  assert.match(r.problem ?? '', /leash/);
});

test('walk: distance home, routing and the leash guard', () => {
  const home = stepsHome(MAP);
  assert.equal(home[5], 0);
  assert.equal(home[6], 1, 'from the mud, home is one step');
  assert.equal(home[2], 3, 'from cell 2 the only way is through the mud (2) then the doormat (1)');
  assert.equal(home[15], 5);
  assert.equal(home[1], Infinity, 'a thing is not walkable');

  const route = shortestRoute(MAP, 5, 15, 99);
  assert.ok(route);
  assert.equal(routeCost(MAP, route ?? []), 5);

  // With 11 of 12 steps used, the dog may only step somewhere it can return from.
  assert.equal(canStep(MAP, home, 5, 11, 4), false);
  assert.equal(canStep(MAP, home, 5, 10, 4), true);
  assert.equal(canStep(MAP, home, 5, 0, 9), false, 'not onto a house');
  assert.equal(routeTo(MAP, home, 5, 0, 15)?.length, 4);
  assert.equal(routeTo(MAP, home, 5, 4, 15), null, 'not enough leash left to come back');
});

test('streaks', () => {
  let s = advanceStreak(EMPTY_STREAK, '2026-12-01');
  assert.deepEqual(s, { current: 1, best: 1, last: '2026-12-01' });
  s = advanceStreak(s, '2026-12-02');
  s = advanceStreak(s, '2026-12-02');
  assert.equal(s.current, 2, 'the same day twice counts once');
  assert.equal(liveStreak(s, '2026-12-03'), 2, 'still alive the next day');
  assert.equal(liveStreak(s, '2026-12-04'), 0, 'lapsed after a missed day');
  s = advanceStreak(s, '2026-12-05');
  assert.deepEqual(s, { current: 1, best: 2, last: '2026-12-05' });
});

test('share text and ratings', () => {
  assert.equal(rating(20, 20).label, 'Perfect walk');
  assert.equal(rating(18, 20).paws, 4);
  assert.equal(rating(15, 20).paws, 3);
  assert.equal(rating(3, 20).paws, 1);
  const text = shareText({ number: 3, weekday: 'Thursday', score: 18, par: 20, steps: 22, leash: 23, streak: 4 });
  assert.equal(text, 'Sniffari #3 (Thursday): 18 of 20 sniff points, 22/23 steps. Great walk 🐾🐾🐾🐾 · 4-day streak');
  assert.doesNotMatch(shareText({ number: 1, weekday: 'Monday', score: 5, par: 9, steps: 9, leash: 10, streak: 1 }), /streak/);
  assert.equal(formatSecs(67), '1:07');
  assert.equal(formatSecs(null), '—');
});
