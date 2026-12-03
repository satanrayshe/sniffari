// Walk rules: scoring a path, how far home is, and the shortest way between
// two squares. Used live by the client and again by the server to check a
// finished walk.

import { areAdjacent, isWalkable, neighbours, objectValue, sniffTable, stepCost, type MapCore } from './puzzle.ts';

export type WalkResult = {
  /** False if the path breaks a rule (see `problem`). */
  ok: boolean;
  problem: string | null;
  /** Steps used (mud counts twice). */
  steps: number;
  /** Indexes into map.objects, in the order they were first sniffed. */
  sniffed: number[];
  score: number;
  /** Last square of the path. */
  end: number;
  atHome: boolean;
};

/**
 * Scores a path. The path lists every square in order and starts on the
 * doormat. Revisiting squares is allowed; each thing counts once.
 */
export function evaluateWalk(m: MapCore, path: readonly number[], table = sniffTable(m)): WalkResult {
  const fail = (problem: string): WalkResult => ({
    ok: false,
    problem,
    steps: 0,
    sniffed: [],
    score: 0,
    end: m.home,
    atHome: true,
  });
  if (path.length === 0 || path[0] !== m.home) return fail('A walk starts on the doormat.');
  const seen = new Set<number>();
  const sniffed: number[] = [];
  const sniff = (cell: number): void => {
    for (const idx of table[cell] ?? []) {
      if (!seen.has(idx)) {
        seen.add(idx);
        sniffed.push(idx);
      }
    }
  };
  sniff(m.home);
  let steps = 0;
  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1] as number;
    const cell = path[i] as number;
    if (!Number.isInteger(cell) || !areAdjacent(m.size, prev, cell)) return fail('Every step must go to a touching square.');
    if (!isWalkable(m, cell)) return fail('The dog cannot walk there.');
    steps += stepCost(m, cell);
    sniff(cell);
  }
  const score = sniffed.reduce((sum, idx) => sum + objectValue(m.objects[idx] as (typeof m.objects)[number]), 0);
  const end = path[path.length - 1] as number;
  if (steps > m.leash) {
    return { ok: false, problem: 'The leash is not that long.', steps, sniffed, score, end, atHome: end === m.home };
  }
  return { ok: true, problem: null, steps, sniffed, score, end, atHome: end === m.home };
}

/**
 * Fewest steps from each square back to the doormat (Infinity if there is no
 * way). Walking onto mud costs 2, so the cost of a route is the sum of the
 * squares you step onto.
 */
export function stepsHome(m: Pick<MapCore, 'size' | 'cells' | 'home'>): number[] {
  const n = m.size * m.size;
  const dist = new Array<number>(n).fill(Infinity);
  dist[m.home] = 0;
  // Costs are 1 or 2, so a tiny bucket queue is exact and fast.
  const buckets: number[][] = [[m.home]];
  for (let d = 0; d < buckets.length; d++) {
    const list = buckets[d];
    if (!list) continue;
    for (const u of list) {
      if (dist[u] !== d) continue;
      // Reaching u from a neighbour v costs stepCost(u).
      const cost = stepCost(m, u);
      for (const v of neighbours(m.size, u)) {
        if (!isWalkable(m, v)) continue;
        const nd = d + cost;
        if (nd < (dist[v] as number)) {
          dist[v] = nd;
          (buckets[nd] ??= []).push(v);
        }
      }
    }
  }
  return dist;
}

/**
 * Shortest route from `from` to `to` as the list of squares after `from`.
 * Returns null if there is none within `maxSteps`. Ties are broken the same
 * way every time (neighbour order), so routes are stable.
 */
export function shortestRoute(
  m: Pick<MapCore, 'size' | 'cells'>,
  from: number,
  to: number,
  maxSteps: number,
): number[] | null {
  if (from === to) return [];
  if (!isWalkable(m, to)) return null;
  const n = m.size * m.size;
  const dist = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  dist[from] = 0;
  const buckets: number[][] = [[from]];
  for (let d = 0; d < buckets.length && d <= maxSteps; d++) {
    const list = buckets[d];
    if (!list) continue;
    for (const u of list) {
      if (dist[u] !== d) continue;
      if (u === to) break;
      for (const v of neighbours(m.size, u)) {
        if (!isWalkable(m, v)) continue;
        const nd = d + stepCost(m, v);
        if (nd < (dist[v] as number) && nd <= maxSteps) {
          dist[v] = nd;
          prev[v] = u;
          (buckets[nd] ??= []).push(v);
        }
      }
    }
  }
  if (!Number.isFinite(dist[to])) return null;
  const route: number[] = [];
  for (let c = to; c !== from; c = prev[c] as number) {
    if (c < 0) return null;
    route.push(c);
  }
  return route.reverse();
}

/** Fewest steps from `from` to every square (Infinity where there is no way). */
export function stepsFrom(m: Pick<MapCore, 'size' | 'cells'>, from: number): number[] {
  const n = m.size * m.size;
  const dist = new Array<number>(n).fill(Infinity);
  dist[from] = 0;
  const buckets: number[][] = [[from]];
  for (let d = 0; d < buckets.length; d++) {
    const list = buckets[d];
    if (!list) continue;
    for (const u of list) {
      if (dist[u] !== d) continue;
      for (const v of neighbours(m.size, u)) {
        if (!isWalkable(m, v)) continue;
        const nd = d + stepCost(m, v);
        if (nd < (dist[v] as number)) {
          dist[v] = nd;
          (buckets[nd] ??= []).push(v);
        }
      }
    }
  }
  return dist;
}

/**
 * For each square: 1 if the dog can still walk there from `end` and get home
 * inside the leash, else 0.
 */
export function reachable(m: MapCore, home: readonly number[], end: number, stepsUsed: number): Uint8Array {
  const from = stepsFrom(m, end);
  const out = new Uint8Array(m.size * m.size);
  const spare = m.leash - stepsUsed;
  for (let c = 0; c < out.length; c++) {
    out[c] = (from[c] ?? Infinity) + (home[c] ?? Infinity) <= spare ? 1 : 0;
  }
  return out;
}

/** The cost of a list of squares (each square's step cost added up). */
export function routeCost(m: Pick<MapCore, 'cells'>, cells: readonly number[]): number {
  return cells.reduce((sum, c) => sum + stepCost(m, c), 0);
}

/**
 * Can the dog step from the end of the walk onto `to` and still get home
 * inside the leash?
 */
export function canStep(m: MapCore, home: readonly number[], end: number, stepsUsed: number, to: number): boolean {
  if (!areAdjacent(m.size, end, to) || !isWalkable(m, to)) return false;
  const after = stepsUsed + stepCost(m, to);
  return after + (home[to] ?? Infinity) <= m.leash;
}

/**
 * The route to `to` that keeps a way home open, or null. Used for taps on a
 * square further away than one step.
 */
export function routeTo(m: MapCore, home: readonly number[], end: number, stepsUsed: number, to: number): number[] | null {
  const spare = m.leash - stepsUsed - (home[to] ?? Infinity);
  if (spare < 0) return null;
  const route = shortestRoute(m, end, to, spare);
  if (!route || route.length === 0) return null;
  return route;
}
