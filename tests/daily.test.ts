import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, walkNumber, weekdayIndex } from '../src/shared/dates.ts';
import { WEEK, generatePuzzle, generateWithInfo } from '../src/shared/generator.ts';
import { OBJECT_INFO, isWalkableChar, neighbours, toPublic, totalValue } from '../src/shared/puzzle.ts';
import { evaluateWalk, stepsHome } from '../src/shared/walk.ts';

const START = '2026-12-01';
const DAYS = 120;

test('the same date always gives the same map', () => {
  for (const date of ['2026-12-03', '2026-12-07', '2027-06-30']) {
    assert.deepEqual(generatePuzzle(date), generatePuzzle(date));
  }
  assert.notEqual(generatePuzzle('2026-12-03').cells, generatePuzzle('2026-12-04').cells);
});

test(`${DAYS} days of maps are valid, fair and quick to build`, () => {
  let slowest = 0;
  for (let i = 0; i < DAYS; i++) {
    const date = addDays(START, i);
    const t0 = performance.now();
    const { puzzle: p, passed } = generateWithInfo(date);
    slowest = Math.max(slowest, performance.now() - t0);
    const plan = WEEK[weekdayIndex(date)];
    assert.ok(plan);
    assert.ok(passed, `${date} met every quality check`);
    assert.equal(p.number, walkNumber(date));
    assert.equal(p.size, plan.size);
    assert.equal(p.cells.length, p.size * p.size);
    assert.equal(p.cells[p.home], 'H');
    assert.equal([...p.cells].filter((c) => c === 'H').length, 1);
    assert.equal([...p.cells].filter((c) => c === 'o').length, p.objects.length);

    // Every walkable square can reach home, and every thing can be sniffed.
    const home = stepsHome(p);
    for (let cell = 0; cell < p.cells.length; cell++) {
      if (isWalkableChar(p.cells[cell])) assert.ok(Number.isFinite(home[cell]), `${date} square ${cell} is reachable`);
    }
    for (const o of p.objects) {
      assert.equal(p.cells[o.cell], 'o');
      assert.ok(
        neighbours(p.size, o.cell).some((n) => isWalkableChar(p.cells[n])),
        `${date} ${o.kind} at ${o.cell} has a square beside it`,
      );
      assert.ok(!neighbours(p.size, p.home).includes(o.cell), 'nothing is sniffable from the doormat');
    }

    // The leash forces a choice, and the perfect route is real.
    assert.equal(p.total, totalValue(p.objects));
    assert.ok(p.leash < p.allSteps, `${date} leash ${p.leash} < ${p.allSteps}`);
    assert.ok(p.par < p.total);
    assert.ok(p.par >= Math.ceil(p.total * (plan.target - 0.16)), `${date} par ${p.par}/${p.total}`);
    assert.ok(p.leash >= plan.minLeash);
    const r = evaluateWalk(p, p.perfectRoute);
    assert.equal(r.ok, true, `${date}: ${r.problem}`);
    assert.equal(r.atHome, true);
    assert.equal(r.score, p.par, `${date} perfect route scores par`);
    assert.ok(r.steps <= p.leash);
    assert.ok(p.objects.some((o) => OBJECT_INFO[o.kind].value >= 4), `${date} has a big prize`);
  }
  assert.ok(slowest < 500, `slowest map took ${slowest.toFixed(0)} ms`);
});

test('the week has a shape: bigger maps at the weekend', () => {
  const sizes = [0, 1, 2, 3, 4, 5, 6].map((d) => WEEK[d]?.size ?? 0);
  assert.equal(WEEK[1]?.size, Math.min(...sizes), 'Monday is the smallest');
  assert.equal(WEEK[0]?.size, Math.max(...sizes), 'Sunday is the biggest');
  assert.ok((WEEK[0]?.target ?? 1) < (WEEK[1]?.target ?? 0), 'Sunday leaves more out than Monday');
});

test('the public map never carries the perfect route', () => {
  const pub = toPublic(generatePuzzle('2026-12-03'));
  assert.equal('perfectRoute' in pub, false);
  assert.equal('allSteps' in pub, false);
});
