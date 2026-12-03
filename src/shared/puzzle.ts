// The Sniffari map model, shared by the generator, the solver, the server and
// the client.
//
// A map is a square grid stored row-major. Each cell is one character:
//   .  grass or pavement (walkable, 1 step)
//   ~  mud (walkable, 2 steps)
//   =  bridge (walkable, 1 step)
//   H  the doormat at home (walkable, start and finish)
//   #  house        %  hedge        w  water        o  a sniffable thing
// Things ("objects") are never walkable. The dog sniffs a thing by walking on
// any square that touches it on one of its four sides.

export const OBJECT_KINDS = ['lamp', 'bench', 'tree', 'flowers', 'hydrant', 'bin', 'pup', 'cart'] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

export const OBJECT_INFO: Record<ObjectKind, { value: number; name: string }> = {
  lamp: { value: 1, name: 'Lamp post' },
  bench: { value: 1, name: 'Bench' },
  tree: { value: 2, name: 'Tree' },
  flowers: { value: 2, name: 'Flower bed' },
  hydrant: { value: 3, name: 'Hydrant' },
  bin: { value: 3, name: 'Bin' },
  pup: { value: 4, name: 'Dog friend' },
  cart: { value: 5, name: 'Food cart' },
};

export const THEMES = ['park', 'rain', 'market', 'river', 'evening', 'bigpark', 'sunday'] as const;
export type ThemeId = (typeof THEMES)[number];

export type MapObject = { cell: number; kind: ObjectKind };

/** What the client needs to play. Never contains a solution. */
export type PublicPuzzle = {
  v: 1;
  date: string;
  number: number;
  theme: ThemeId;
  title: string;
  size: number;
  cells: string;
  objects: MapObject[];
  home: number;
  leash: number;
  /** Best score possible within the leash. */
  par: number;
  /** Sum of every thing on the map (more than the leash allows). */
  total: number;
};

/** Server-side puzzle: adds one perfect route for the reveal after finishing. */
export type Puzzle = PublicPuzzle & {
  perfectRoute: number[];
  /** How many different sets of things reach the perfect score. */
  perfectSets: number;
  /** Steps needed to sniff everything (always more than the leash). */
  allSteps: number;
};

export function toPublic(p: Puzzle): PublicPuzzle {
  return {
    v: p.v,
    date: p.date,
    number: p.number,
    theme: p.theme,
    title: p.title,
    size: p.size,
    cells: p.cells,
    objects: p.objects,
    home: p.home,
    leash: p.leash,
    par: p.par,
    total: p.total,
  };
}

export type MapCore = Pick<PublicPuzzle, 'size' | 'cells' | 'objects' | 'home' | 'leash'>;

export const isWalkableChar = (ch: string | undefined): boolean =>
  ch === '.' || ch === '~' || ch === '=' || ch === 'H';

export function isWalkable(m: Pick<MapCore, 'cells'>, cell: number): boolean {
  return isWalkableChar(m.cells[cell]);
}

/** Steps it costs to walk onto a cell (Infinity if you cannot). */
export function stepCost(m: Pick<MapCore, 'cells'>, cell: number): number {
  const ch = m.cells[cell];
  if (ch === '~') return 2;
  return isWalkableChar(ch) ? 1 : Infinity;
}

export const rowOf = (size: number, cell: number): number => Math.floor(cell / size);
export const colOf = (size: number, cell: number): number => cell % size;

/** Orthogonal neighbours inside the grid, in a fixed order (up, right, down, left). */
export function neighbours(size: number, cell: number): number[] {
  const r = rowOf(size, cell);
  const c = colOf(size, cell);
  const out: number[] = [];
  if (r > 0) out.push(cell - size);
  if (c < size - 1) out.push(cell + 1);
  if (r < size - 1) out.push(cell + size);
  if (c > 0) out.push(cell - 1);
  return out;
}

export function areAdjacent(size: number, a: number, b: number): boolean {
  if (a < 0 || b < 0 || a >= size * size || b >= size * size) return false;
  const dr = Math.abs(rowOf(size, a) - rowOf(size, b));
  const dc = Math.abs(colOf(size, a) - colOf(size, b));
  return dr + dc === 1;
}

export const objectValue = (o: MapObject): number => OBJECT_INFO[o.kind].value;

/** For every cell, the indexes (into m.objects) of things it lets you sniff. */
export function sniffTable(m: Pick<MapCore, 'size' | 'objects'>): number[][] {
  const byCell = new Map<number, number>();
  m.objects.forEach((o, i) => byCell.set(o.cell, i));
  const table: number[][] = [];
  for (let cell = 0; cell < m.size * m.size; cell++) {
    const list: number[] = [];
    for (const n of neighbours(m.size, cell)) {
      const idx = byCell.get(n);
      if (idx !== undefined) list.push(idx);
    }
    table.push(list);
  }
  return table;
}

export function totalValue(objects: readonly MapObject[]): number {
  return objects.reduce((sum, o) => sum + objectValue(o), 0);
}
