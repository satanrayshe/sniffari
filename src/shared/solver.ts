// Exact solver. A state is (square, set of things sniffed so far). Shortest
// walks over those states (Dijkstra with a bucket queue, since every step
// costs 1 or 2) give, for every set of things, the fewest steps of a walk that
// leaves home, sniffs exactly that set and comes back. From that table the
// perfect score for any leash is a lookup.

import { isWalkable, neighbours, objectValue, sniffTable, stepCost, type MapCore } from './puzzle.ts';

export const MAX_OBJECTS = 12;
const UNSEEN = 0xffff;

export type SolveTable = {
  /** Fewest steps for a closed walk sniffing exactly `mask` (UNSEEN if none within the bound). */
  homeSteps: Uint16Array;
  /** Score of each mask. */
  value: Int32Array;
  /** Rebuilds the path (doormat to doormat) for a mask, or null. */
  route(mask: number): number[] | null;
};

export type Best = {
  score: number;
  steps: number;
  mask: number;
  /** Number of different sets of things that reach `score` inside the leash. */
  sets: number;
};

export function buildTable(m: Pick<MapCore, 'size' | 'cells' | 'objects' | 'home'>, bound = 200): SolveTable {
  const k = m.objects.length;
  if (k > MAX_OBJECTS) throw new Error(`Too many things for the solver: ${k}`);
  const M = 1 << k;
  const n = m.size * m.size;
  const table = sniffTable(m);
  const cellMask = new Int32Array(n);
  for (let c = 0; c < n; c++) for (const idx of table[c] ?? []) cellMask[c] = (cellMask[c] as number) | (1 << idx);

  const value = new Int32Array(M);
  for (let mask = 1; mask < M; mask++) {
    const low = mask & -mask;
    const bit = 31 - Math.clz32(low);
    value[mask] = (value[mask ^ low] as number) + objectValue(m.objects[bit] as (typeof m.objects)[number]);
  }

  const dist = new Uint16Array(n * M).fill(UNSEEN);
  const parent = new Int32Array(n * M).fill(-1);
  const start = m.home * M + (cellMask[m.home] as number);
  dist[start] = 0;
  const buckets: number[][] = [[start]];
  const walkable = new Uint8Array(n);
  const cost = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    walkable[c] = isWalkable(m, c) ? 1 : 0;
    cost[c] = walkable[c] ? stepCost(m, c) : 0;
  }
  const nbrs = Array.from({ length: n }, (_, c) => neighbours(m.size, c).filter((v) => walkable[v] === 1));

  for (let d = 0; d < buckets.length && d <= bound; d++) {
    const list = buckets[d];
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const s = list[i] as number;
      if (dist[s] !== d) continue;
      const cell = (s / M) | 0;
      const mask = s - cell * M;
      for (const v of nbrs[cell] as number[]) {
        const nd = d + (cost[v] as number);
        if (nd > bound) continue;
        const t = v * M + (mask | (cellMask[v] as number));
        if (nd < (dist[t] as number)) {
          dist[t] = nd;
          parent[t] = s;
          (buckets[nd] ??= []).push(t);
        }
      }
    }
  }

  const homeSteps = dist.slice(m.home * M, m.home * M + M);
  return {
    homeSteps,
    value,
    route(mask: number): number[] | null {
      let s = m.home * M + mask;
      if (dist[s] === UNSEEN) return null;
      const cells: number[] = [];
      while (s !== -1) {
        cells.push((s / M) | 0);
        s = parent[s] as number;
      }
      return cells.reverse();
    },
  };
}

/** Best score inside `leash` steps; ties go to the fewest steps, then the lowest mask. */
export function bestWithin(t: SolveTable, leash: number): Best {
  let score = -1;
  let steps = Infinity;
  let bestMask = 0;
  let sets = 0;
  for (let mask = 0; mask < t.homeSteps.length; mask++) {
    const s = t.homeSteps[mask] as number;
    if (s === UNSEEN || s > leash) continue;
    const v = t.value[mask] as number;
    if (v > score) {
      score = v;
      steps = s;
      bestMask = mask;
      sets = 1;
    } else if (v === score) {
      sets++;
      if (s < steps) {
        steps = s;
        bestMask = mask;
      }
    }
  }
  if (score < 0) return { score: 0, steps: 0, mask: 0, sets: 0 };
  return { score, steps, mask: bestMask, sets };
}

/** Fewest steps to sniff every thing on the map (Infinity if impossible). */
export function stepsForAll(t: SolveTable): number {
  const full = t.homeSteps.length - 1;
  const steps = t.homeSteps[full] as number;
  return steps === UNSEEN ? Infinity : steps;
}
