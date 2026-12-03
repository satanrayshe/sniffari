// The walk being planned: path, score, leash and what can happen next.

import { useCallback, useMemo, useRef, useState } from 'react';
import { OBJECT_INFO, areAdjacent, neighbours, sniffTable, type PublicPuzzle } from '../../shared/puzzle.ts';
import { canStep, evaluateWalk, reachable, routeTo, shortestRoute, stepsHome, type WalkResult } from '../../shared/walk.ts';
import type { Pop } from '../components/MapView.tsx';

export type StepEvent = { kind: 'step' | 'undo' | 'clear' | 'blocked' | 'home'; sniffedNow: number[]; result: WalkResult };

export type WalkState = {
  path: number[];
  result: WalkResult;
  stepsLeft: number;
  homeSteps: number;
  reach: Uint8Array;
  next: Set<number>;
  sniffed: Set<number>;
  pops: Pop[];
  stepTo(cell: number): StepEvent | null;
  undo(): StepEvent | null;
  clear(): StepEvent | null;
  walkHome(): StepEvent | null;
  setPath(path: number[]): void;
};

let popId = 1;

export function useWalk(puzzle: PublicPuzzle, initial: readonly number[] | null, onChange: (path: number[]) => void): WalkState {
  const table = useMemo(() => sniffTable(puzzle), [puzzle]);
  const home = useMemo(() => stepsHome(puzzle), [puzzle]);
  const start = useMemo(() => {
    if (initial && initial.length > 0 && evaluateWalk(puzzle, initial, table).ok) return [...initial];
    return [puzzle.home];
  }, [puzzle, initial, table]);
  const [path, setPathState] = useState<number[]>(start);
  const [pops, setPops] = useState<Pop[]>([]);
  const pathRef = useRef(start);

  const result = useMemo(() => evaluateWalk(puzzle, path, table), [puzzle, path, table]);
  const end = result.end;
  const reach = useMemo(() => reachable(puzzle, home, end, result.steps), [puzzle, home, end, result.steps]);
  const next = useMemo(
    () => new Set(neighbours(puzzle.size, end).filter((c) => canStep(puzzle, home, end, result.steps, c))),
    [puzzle, home, end, result.steps],
  );
  const sniffed = useMemo(() => new Set(result.sniffed), [result.sniffed]);

  const commit = useCallback(
    (nextPath: number[], kind: StepEvent['kind']): StepEvent => {
      const before = evaluateWalk(puzzle, pathRef.current, table);
      const after = evaluateWalk(puzzle, nextPath, table);
      const had = new Set(before.sniffed);
      const sniffedNow = after.sniffed.filter((i) => !had.has(i));
      pathRef.current = nextPath;
      setPathState(nextPath);
      onChange(nextPath);
      if (sniffedNow.length > 0) {
        const added: Pop[] = sniffedNow.map((i) => {
          const o = puzzle.objects[i];
          return { id: popId++, cell: o?.cell ?? 0, text: `+${o ? OBJECT_INFO[o.kind].value : 0}` };
        });
        setPops((p) => [...p, ...added]);
        const ids = new Set(added.map((a) => a.id));
        window.setTimeout(() => setPops((p) => p.filter((x) => !ids.has(x.id))), 1000);
      }
      return { kind, sniffedNow, result: after };
    },
    [puzzle, table, onChange],
  );

  const stepTo = useCallback(
    (cell: number): StepEvent | null => {
      const cur = pathRef.current;
      const r = evaluateWalk(puzzle, cur, table);
      const last = r.end;
      if (cell === last) return null;
      // Stepping back onto the previous square undoes the last step.
      if (cur.length >= 2 && cell === cur[cur.length - 2]) return commit(cur.slice(0, -1), 'undo');
      if (areAdjacent(puzzle.size, last, cell)) {
        if (!canStep(puzzle, home, last, r.steps, cell)) return { kind: 'blocked', sniffedNow: [], result: r };
        return commit([...cur, cell], cell === puzzle.home ? 'home' : 'step');
      }
      const route = routeTo(puzzle, home, last, r.steps, cell);
      if (!route) return { kind: 'blocked', sniffedNow: [], result: r };
      return commit([...cur, ...route], cell === puzzle.home ? 'home' : 'step');
    },
    [puzzle, table, home, commit],
  );

  const undo = useCallback((): StepEvent | null => {
    const cur = pathRef.current;
    if (cur.length < 2) return null;
    return commit(cur.slice(0, -1), 'undo');
  }, [commit]);

  const clear = useCallback((): StepEvent | null => {
    if (pathRef.current.length < 2) return null;
    return commit([puzzle.home], 'clear');
  }, [commit, puzzle.home]);

  const walkHome = useCallback((): StepEvent | null => {
    const cur = pathRef.current;
    const r = evaluateWalk(puzzle, cur, table);
    if (r.atHome) return null;
    const route = shortestRoute(puzzle, r.end, puzzle.home, puzzle.leash - r.steps);
    if (!route) return { kind: 'blocked', sniffedNow: [], result: r };
    return commit([...cur, ...route], 'home');
  }, [puzzle, table, commit]);

  const setPath = useCallback(
    (p: number[]) => {
      pathRef.current = p;
      setPathState(p);
    },
    [],
  );

  return {
    path,
    result,
    stepsLeft: puzzle.leash - result.steps,
    homeSteps: home[end] ?? 0,
    reach,
    next,
    sniffed,
    pops,
    stepTo,
    undo,
    clear,
    walkHome,
    setPath,
  };
}
