import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OBJECT_KINDS, isWalkable, neighbours, objectValue, sniffTable, stepCost, type MapCore } from '../src/shared/puzzle.ts';
import { createRng, hashString } from '../src/shared/rng.ts';
import { bestWithin, buildTable, stepsForAll } from '../src/shared/solver.ts';
import { evaluateWalk } from '../src/shared/walk.ts';

/**
 * Independent check: explore every (square, sniffed set, steps used) state
 * reachable inside the leash, layer by layer, and keep the best score seen
 * back on the doormat. Slow but simple, so it is only used on small maps.
 */
function bruteForce(m: MapCore): number {
  const table = sniffTable(m);
  const maskOf = (cell: number): number => (table[cell] ?? []).reduce((acc, i) => acc | (1 << i), 0);
  const value = (mask: number): number =>
    m.objects.reduce((sum, o, i) => (mask & (1 << i) ? sum + objectValue(o) : sum), 0);
  const seen = new Set<string>();
  let best = value(maskOf(m.home));
  const stack: [number, number, number][] = [[m.home, maskOf(m.home), 0]];
  while (stack.length) {
    const [cell, mask, steps] = stack.pop() as [number, number, number];
    const key = `${cell}:${mask}:${steps}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (cell === m.home) best = Math.max(best, value(mask));
    for (const v of neighbours(m.size, cell)) {
      if (!isWalkable(m, v)) continue;
      const ns = steps + stepCost(m, v);
      if (ns > m.leash) continue;
      stack.push([v, mask | maskOf(v), ns]);
    }
  }
  return best;
}

function randomMap(seed: number): MapCore {
  const rng = createRng(hashString(`solver-test:${seed}`));
  const size = rng.int(4, 5);
  const cells = new Array<string>(size * size).fill('.');
  const home = rng.int(0, size * size - 1);
  cells[home] = 'H';
  const objects: MapCore['objects'] = [];
  for (const cell of rng.shuffle(Array.from({ length: size * size }, (_, i) => i))) {
    if (cell === home) continue;
    const r = rng.next();
    if (r < 0.12) cells[cell] = '#';
    else if (r < 0.32 && objects.length < 6) {
      cells[cell] = 'o';
      objects.push({ cell, kind: rng.pick(OBJECT_KINDS) });
    } else if (r < 0.4) cells[cell] = '~';
  }
  return { size, cells: cells.join(''), objects, home, leash: rng.int(4, 12) };
}

test('solver matches a brute-force search on 60 small random maps', () => {
  for (let seed = 0; seed < 60; seed++) {
    const m = randomMap(seed);
    const t = buildTable(m);
    const best = bestWithin(t, m.leash);
    assert.equal(best.score, bruteForce(m), `map ${seed}`);
  }
});

test('the rebuilt perfect route really scores the perfect score', () => {
  for (let seed = 0; seed < 60; seed++) {
    const m = randomMap(seed);
    const t = buildTable(m);
    const best = bestWithin(t, m.leash);
    const route = t.route(best.mask);
    assert.ok(route, `map ${seed} has a route`);
    const r = evaluateWalk(m, route ?? []);
    assert.equal(r.ok, true, `map ${seed}: ${r.problem}`);
    assert.equal(r.atHome, true);
    assert.equal(r.score, best.score);
    assert.equal(r.steps, best.steps);
  }
});

test('stepsForAll is the leash at which everything becomes reachable', () => {
  for (let seed = 0; seed < 30; seed++) {
    const m = randomMap(seed);
    const t = buildTable(m);
    const all = stepsForAll(t);
    if (!Number.isFinite(all)) continue;
    const total = m.objects.reduce((s, o) => s + objectValue(o), 0);
    assert.equal(bestWithin(t, all).score, total, `map ${seed}`);
    if (all > 0) assert.ok(bestWithin(t, all - 1).score < total || all === 0, `map ${seed}`);
  }
});
