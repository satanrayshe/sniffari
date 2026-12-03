// Daily map generator. One UTC date always gives the same map. The weekday
// sets size, theme and how tight the leash is, so the week has a shape:
// small and gentle on Monday, big and tight at the weekend.

import { walkNumber, weekdayIndex } from './dates.ts';
import {
  OBJECT_INFO,
  isWalkableChar,
  neighbours,
  totalValue,
  type MapObject,
  type ObjectKind,
  type Puzzle,
  type ThemeId,
} from './puzzle.ts';
import { createRng, hashString, type Rng } from './rng.ts';
import { bestWithin, buildTable, stepsForAll } from './solver.ts';

type Range = readonly [number, number];

export type DayPlan = {
  theme: ThemeId;
  title: string;
  size: number;
  objects: Range;
  blocks: Range;
  mud: Range;
  river: boolean;
  pond: boolean;
  /** The perfect walk should reach about this share of all the points. */
  target: number;
  /** Shortest leash allowed, so weekend walks feel long. */
  minLeash: number;
};

export const WEEK: Record<number, DayPlan> = {
  1: { theme: 'park', title: 'Monday park stroll', size: 7, objects: [7, 8], blocks: [4, 6], mud: [0, 0], river: false, pond: false, target: 0.86, minLeash: 12 },
  2: { theme: 'rain', title: 'Rainy Tuesday streets', size: 7, objects: [8, 9], blocks: [5, 7], mud: [4, 6], river: false, pond: false, target: 0.82, minLeash: 14 },
  3: { theme: 'market', title: 'Wednesday market', size: 8, objects: [9, 10], blocks: [6, 8], mud: [0, 0], river: false, pond: false, target: 0.8, minLeash: 16 },
  4: { theme: 'river', title: 'Thursday by the river', size: 8, objects: [9, 10], blocks: [3, 5], mud: [2, 3], river: true, pond: false, target: 0.78, minLeash: 18 },
  5: { theme: 'evening', title: 'Friday evening walk', size: 8, objects: [10, 11], blocks: [6, 8], mud: [0, 0], river: false, pond: false, target: 0.76, minLeash: 18 },
  6: { theme: 'bigpark', title: 'Saturday in the big park', size: 9, objects: [11, 12], blocks: [5, 7], mud: [3, 5], river: false, pond: true, target: 0.72, minLeash: 22 },
  0: { theme: 'sunday', title: 'Long Sunday walk', size: 9, objects: [12, 12], blocks: [6, 8], mud: [0, 2], river: true, pond: false, target: 0.7, minLeash: 26 },
};

/** Which things turn up where. Higher weight = more common. */
const KIND_WEIGHTS: Record<ThemeId, Partial<Record<ObjectKind, number>>> = {
  park: { tree: 4, flowers: 3, bench: 2, pup: 2, hydrant: 1, cart: 1, lamp: 1 },
  rain: { hydrant: 3, lamp: 3, bin: 2, tree: 2, pup: 1, cart: 1, bench: 1 },
  market: { cart: 3, bin: 3, flowers: 2, lamp: 2, pup: 2, hydrant: 1, bench: 1 },
  river: { tree: 3, bench: 3, pup: 2, flowers: 2, lamp: 1, cart: 1, hydrant: 1 },
  evening: { lamp: 4, bin: 2, hydrant: 2, pup: 2, cart: 1, tree: 1, bench: 1 },
  bigpark: { tree: 4, flowers: 3, bench: 2, pup: 2, cart: 1, hydrant: 1, lamp: 1 },
  sunday: { tree: 2, flowers: 2, bench: 2, pup: 2, cart: 2, hydrant: 2, lamp: 2, bin: 2 },
};

/** Block characters per theme: houses (#) or hedges (%). */
const BLOCK_MIX: Record<ThemeId, number> = {
  park: 0.2,
  rain: 0.8,
  market: 0.75,
  river: 0.5,
  evening: 0.8,
  bigpark: 0.15,
  sunday: 0.4,
};

const SHAPES: readonly (readonly [number, number])[] = [
  [1, 1],
  [1, 2],
  [2, 1],
  [2, 2],
  [1, 3],
  [3, 1],
  [1, 2],
  [2, 1],
];

const MAX_ATTEMPTS = 40;
const MIN_LEASH = 10;

export type Candidate = { puzzle: Puzzle; passed: boolean };

export function planFor(date: string): DayPlan {
  return WEEK[weekdayIndex(date)] as DayPlan;
}

/** The map for a date. Deterministic: the same date always gives the same map. */
export function generatePuzzle(date: string): Puzzle {
  return generateWithInfo(date).puzzle;
}

/** Same as generatePuzzle, plus which attempt won and whether it met every check. */
export function generateWithInfo(date: string): { puzzle: Puzzle; attempt: number; passed: boolean } {
  const plan = planFor(date);
  let fallback: { puzzle: Puzzle; attempt: number } | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const rng = createRng(hashString(`sniffari:${date}:${attempt}`));
    const c = tryBuild(date, plan, rng);
    if (!c) continue;
    if (c.passed) return { puzzle: c.puzzle, attempt, passed: true };
    fallback ??= { puzzle: c.puzzle, attempt };
  }
  if (fallback) return { ...fallback, passed: false };
  throw new Error(`Could not build a map for ${date}`);
}

function grid(size: number): string[] {
  return new Array<string>(size * size).fill('.');
}

/** Every walkable square reachable from home? */
function connected(cells: readonly string[], size: number, home: number): boolean {
  const seen = new Uint8Array(cells.length);
  const stack = [home];
  seen[home] = 1;
  let count = 1;
  while (stack.length) {
    const u = stack.pop() as number;
    for (const v of neighbours(size, u)) {
      if (!seen[v] && isWalkableChar(cells[v])) {
        seen[v] = 1;
        count++;
        stack.push(v);
      }
    }
  }
  let walkable = 0;
  for (const ch of cells) if (isWalkableChar(ch)) walkable++;
  return count === walkable;
}

function nearHome(size: number, home: number, cell: number): boolean {
  return cell === home || neighbours(size, home).includes(cell);
}

function weightedKind(rng: Rng, theme: ThemeId): ObjectKind {
  const entries = Object.entries(KIND_WEIGHTS[theme]) as [ObjectKind, number][];
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * total;
  for (const [kind, w] of entries) {
    r -= w;
    if (r < 0) return kind;
  }
  return entries[entries.length - 1]?.[0] ?? 'tree';
}

export function tryBuild(date: string, plan: DayPlan, rng: Rng): Candidate | null {
  const size = plan.size;
  const cells = grid(size);

  // Home: an inner square, so walks can loop around it.
  const r0 = rng.int(1, size - 2);
  const c0 = rng.int(1, size - 2);
  const home = r0 * size + c0;
  cells[home] = 'H';

  // A river across the map with one or two bridges.
  if (plan.river) {
    const vertical = rng.next() < 0.5;
    const options: number[] = [];
    for (let i = 2; i <= size - 3; i++) if (i !== (vertical ? c0 : r0)) options.push(i);
    const line = rng.pick(options);
    const across: number[] = [];
    for (let j = 0; j < size; j++) across.push(vertical ? j * size + line : line * size + j);
    for (const cell of across) cells[cell] = 'w';
    const bridges = rng.int(1, 2);
    const spots = rng.shuffle(across.slice(1, -1));
    for (let b = 0; b < bridges; b++) cells[spots[b] as number] = '=';
  }

  // A small pond.
  if (plan.pond) {
    for (let t = 0; t < 20; t++) {
      const pr = rng.int(0, size - 2);
      const pc = rng.int(0, size - 2);
      const block = [pr * size + pc, pr * size + pc + 1, (pr + 1) * size + pc, (pr + 1) * size + pc + 1];
      if (block.some((cell) => cells[cell] !== '.' || nearHome(size, home, cell))) continue;
      for (const cell of block) cells[cell] = 'w';
      if (connected(cells, size, home)) break;
      for (const cell of block) cells[cell] = '.';
    }
  }

  // Houses and hedges in small blocks, keeping every walkable square reachable.
  const blockCount = rng.int(plan.blocks[0], plan.blocks[1]);
  let placed = 0;
  for (let t = 0; t < 80 && placed < blockCount; t++) {
    const [h, w] = rng.pick(SHAPES);
    const br = rng.int(0, size - h);
    const bc = rng.int(0, size - w);
    const ch = rng.next() < BLOCK_MIX[plan.theme] ? '#' : '%';
    const block: number[] = [];
    for (let dr = 0; dr < h; dr++) for (let dc = 0; dc < w; dc++) block.push((br + dr) * size + bc + dc);
    if (block.some((cell) => cells[cell] !== '.' || nearHome(size, home, cell))) continue;
    for (const cell of block) cells[cell] = ch;
    if (connected(cells, size, home)) placed++;
    else for (const cell of block) cells[cell] = '.';
  }

  // Things to sniff. Each needs a walkable square beside it.
  const objectCount = Math.min(rng.int(plan.objects[0], plan.objects[1]), 12);
  const objects: MapObject[] = [];
  const order = rng.shuffle(Array.from({ length: size * size }, (_, i) => i));
  for (const cell of order) {
    if (objects.length >= objectCount) break;
    if (cells[cell] !== '.' || nearHome(size, home, cell)) continue;
    // Keep things apart a little so the map reads clearly.
    if (neighbours(size, cell).some((n) => cells[n] === 'o')) continue;
    cells[cell] = 'o';
    const touchesPath = neighbours(size, cell).some((n) => isWalkableChar(cells[n]));
    if (!touchesPath || !connected(cells, size, home)) {
      cells[cell] = '.';
      continue;
    }
    objects.push({ cell, kind: weightedKind(rng, plan.theme) });
  }
  if (objects.length < objectCount) return null;
  // At least one big prize, and some variety.
  if (!objects.some((o) => OBJECT_INFO[o.kind].value >= 4)) {
    const o = rng.pick(objects);
    o.kind = rng.next() < 0.5 ? 'cart' : 'pup';
  }
  if (new Set(objects.map((o) => o.kind)).size < 3) return null;
  // Objects must still each touch a walkable square (later ones can block earlier ones).
  for (const o of objects) {
    if (!neighbours(size, o.cell).some((n) => isWalkableChar(cells[n]))) return null;
  }

  // Mud on open ground.
  const mudCount = rng.int(plan.mud[0], plan.mud[1]);
  let mud = 0;
  for (const cell of rng.shuffle(Array.from({ length: size * size }, (_, i) => i))) {
    if (mud >= mudCount) break;
    if (cells[cell] !== '.' || nearHome(size, home, cell)) continue;
    cells[cell] = '~';
    mud++;
  }

  const map = { size, cells: cells.join(''), objects, home };
  const table = buildTable(map);
  const allSteps = stepsForAll(table);
  if (!Number.isFinite(allSteps)) return null;
  const total = totalValue(objects);

  // The longest leash whose perfect walk stays at or under the day's target
  // share of all the points, so every day asks you to leave something out.
  const cap = Math.floor(total * plan.target);
  const stride = mudCount === 0 ? 2 : 1;
  let leash = allSteps - 1;
  if (stride === 2) leash -= leash % 2;
  let best = bestWithin(table, leash);
  const floor = Math.max(MIN_LEASH, plan.minLeash);
  while (best.score > cap && leash - stride >= floor) {
    leash -= stride;
    best = bestWithin(table, leash);
  }
  if (leash < floor || best.score <= 0 || best.score > cap) return null;
  const route = table.route(best.mask);
  if (!route) return null;

  const passed =
    best.score >= Math.ceil(total * (plan.target - 0.16)) &&
    best.sets <= 2 &&
    // The perfect walk should use most of the leash; a short one feels like a trick.
    best.steps >= leash - 2;

  const puzzle: Puzzle = {
    v: 1,
    date,
    number: walkNumber(date),
    theme: plan.theme,
    title: plan.title,
    size,
    cells: map.cells,
    objects,
    home,
    leash,
    par: best.score,
    total,
    perfectRoute: route,
    perfectSets: best.sets,
    allSteps,
  };
  return { puzzle, passed };
}
