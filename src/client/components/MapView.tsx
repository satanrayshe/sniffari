// The neighbourhood map as one SVG. Used three ways: the live board, the
// small preview on the launch screen, and the crowd and perfect-walk maps.

import { useRef, type PointerEvent, type ReactElement } from 'react';
import { OBJECT_INFO, colOf, isWalkableChar, rowOf, type PublicPuzzle } from '../../shared/puzzle.ts';
import { Dog, Doormat, Paw, Thing } from './Art.tsx';

export type Pop = { id: number; cell: number; text: string };

type Props = {
  puzzle: PublicPuzzle;
  label: string;
  path?: readonly number[];
  sniffed?: ReadonlySet<number>;
  /** Walkable squares the dog can still reach and come home from. */
  reach?: Uint8Array | null;
  /** Squares the dog can step onto right now. */
  next?: ReadonlySet<number>;
  heat?: readonly number[] | null;
  ghost?: readonly number[] | null;
  pops?: readonly Pop[];
  showDog?: boolean;
  happy?: boolean;
  className?: string;
  onCellDown?: ((cell: number) => void) | undefined;
  onCellEnter?: (cell: number) => void;
  onRelease?: () => void;
};

const C = 100;

const center = (size: number, cell: number): [number, number] => [colOf(size, cell) * C + C / 2, rowOf(size, cell) * C + C / 2];

/** Inset of a merged block on each side: 0 where the neighbour is the same kind. */
function insets(cells: string, size: number, cell: number, ch: string, gap: number): [number, number, number, number] {
  const r = rowOf(size, cell);
  const c = colOf(size, cell);
  const same = (rr: number, cc: number): boolean =>
    rr >= 0 && cc >= 0 && rr < size && cc < size && cells[rr * size + cc] === ch;
  return [same(r - 1, c) ? 0 : gap, same(r, c + 1) ? 0 : gap, same(r + 1, c) ? 0 : gap, same(r, c - 1) ? 0 : gap];
}

function Tile({ puzzle, cell }: { puzzle: PublicPuzzle; cell: number }): ReactElement | null {
  const ch = puzzle.cells[cell] ?? '.';
  const { size, cells } = puzzle;
  if (ch === '#') {
    const [t, r, b, l] = insets(cells, size, cell, '#', 7);
    return (
      <g>
        <rect x={l} y={t} width={C - l - r} height={C - t - b} rx={t && l ? 8 : 0} fill="var(--roof)" />
        <rect x={l} y={t + (C - t - b) / 2 - 3} width={C - l - r} height="6" fill="var(--roof-ridge)" opacity="0.8" />
        {t > 0 && <rect x={l} y={t} width={C - l - r} height="6" fill="#fff" opacity="0.18" />}
      </g>
    );
  }
  if (ch === '%') {
    const [t, r, b, l] = insets(cells, size, cell, '%', 8);
    return (
      <g>
        <rect x={l} y={t} width={C - l - r} height={C - t - b} rx="14" fill="var(--hedge)" />
        <circle cx="30" cy="34" r="11" fill="var(--hedge-light)" opacity="0.7" />
        <circle cx="66" cy="58" r="13" fill="var(--hedge-light)" opacity="0.6" />
        <circle cx="40" cy="70" r="8" fill="var(--hedge-light)" opacity="0.5" />
      </g>
    );
  }
  if (ch === 'w' || ch === '=') {
    const [t, r, b, l] = insets(cells, size, cell, 'w', 0);
    return (
      <g>
        <rect x={l} y={t} width={C - l - r} height={C - t - b} fill="var(--water)" />
        <path d="M18 34 q8 -6 16 0 t16 0" stroke="#fff" strokeOpacity="0.35" strokeWidth="3" fill="none" />
        <path d="M50 70 q8 -6 16 0 t16 0" stroke="#fff" strokeOpacity="0.3" strokeWidth="3" fill="none" />
        {ch === '=' && (
          <g>
            <rect x="0" y="16" width="100" height="68" fill="#a7743f" />
            {[0, 1, 2, 3, 4].map((i) => (
              <rect key={i} x={4 + i * 19.5} y="16" width="15" height="68" fill="#c18c52" />
            ))}
            <rect x="0" y="14" width="100" height="5" fill="#6e4a26" />
            <rect x="0" y="81" width="100" height="5" fill="#6e4a26" />
          </g>
        )}
      </g>
    );
  }
  if (ch === '~') {
    return (
      <g>
        <path d="M20 52 q2 -22 30 -22 q28 0 30 18 q2 22 -26 24 q-36 2 -34 -20 z" fill="var(--mud)" />
        <circle cx="38" cy="48" r="4" fill="#fff" opacity="0.18" />
        <circle cx="62" cy="58" r="3" fill="#fff" opacity="0.15" />
      </g>
    );
  }
  if (ch === 'H') return <Doormat />;
  return null;
}

export function MapView(props: Props): ReactElement {
  const { puzzle } = props;
  const { size } = puzzle;
  const svgRef = useRef<SVGSVGElement>(null);
  const span = size * C;

  const cellAt = (e: PointerEvent<SVGSVGElement>): number | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const box = svg.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * size;
    const y = ((e.clientY - box.top) / box.height) * size;
    if (x < 0 || y < 0 || x >= size || y >= size) return null;
    return Math.floor(y) * size + Math.floor(x);
  };

  const interactive = Boolean(props.onCellDown);
  const path = props.path ?? [];
  const end = path.length > 0 ? (path[path.length - 1] as number) : puzzle.home;
  const [dx, dy] = center(size, end);
  const heatMax = props.heat ? Math.max(1, ...props.heat) : 1;
  const ghost = props.ghost && props.ghost.length > 1 ? props.ghost : null;

  return (
    <svg
      ref={svgRef}
      className={`map ${props.className ?? ''} ${interactive ? 'map--live' : ''}`}
      viewBox={`0 0 ${span} ${span}`}
      role={interactive ? 'application' : 'img'}
      aria-label={props.label}
      onPointerDown={
        interactive
          ? (e) => {
              const cell = cellAt(e);
              if (cell === null) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              props.onCellDown?.(cell);
            }
          : undefined
      }
      onPointerMove={
        interactive
          ? (e) => {
              if (e.buttons === 0 && e.pointerType === 'mouse') return;
              const cell = cellAt(e);
              if (cell !== null) props.onCellEnter?.(cell);
            }
          : undefined
      }
      onPointerUp={interactive ? () => props.onRelease?.() : undefined}
      onPointerCancel={interactive ? () => props.onRelease?.() : undefined}
    >
      {/* Ground */}
      <rect width={span} height={span} fill="var(--ground)" />
      {Array.from({ length: size * size }, (_, cell) =>
        (rowOf(size, cell) + colOf(size, cell)) % 2 === 0 ? (
          <rect key={`g${cell}`} x={colOf(size, cell) * C} y={rowOf(size, cell) * C} width={C} height={C} fill="var(--ground-alt)" />
        ) : null,
      )}

      {/* Crowd heat under everything else */}
      {props.heat &&
        props.heat.map((n, cell) =>
          n > 0 && isWalkableChar(puzzle.cells[cell]) ? (
            <rect
              key={`h${cell}`}
              x={colOf(size, cell) * C + 4}
              y={rowOf(size, cell) * C + 4}
              width={C - 8}
              height={C - 8}
              rx="18"
              fill="var(--heat)"
              opacity={0.12 + 0.68 * (n / heatMax)}
            />
          ) : null,
        )}

      {/* Terrain */}
      {Array.from({ length: size * size }, (_, cell) => {
        const ch = puzzle.cells[cell];
        if (ch === '.' || ch === 'o') return null;
        return (
          <g key={`t${cell}`} transform={`translate(${colOf(size, cell) * C} ${rowOf(size, cell) * C})`}>
            <Tile puzzle={puzzle} cell={cell} />
          </g>
        );
      })}

      {/* Out-of-reach squares */}
      {props.reach &&
        Array.from({ length: size * size }, (_, cell) =>
          isWalkableChar(puzzle.cells[cell]) && props.reach?.[cell] === 0 ? (
            <rect
              key={`d${cell}`}
              x={colOf(size, cell) * C}
              y={rowOf(size, cell) * C}
              width={C}
              height={C}
              fill="var(--dim)"
              className="dimmed"
            />
          ) : null,
        )}

      {/* The perfect walk */}
      {ghost && (
        <polyline
          points={ghost.map((c) => center(size, c).join(',')).join(' ')}
          fill="none"
          stroke="var(--gold)"
          strokeWidth="12"
          strokeDasharray="2 20"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.95"
        />
      )}

      {/* Your trail */}
      {path.length > 1 && (
        <g className="trail">
          <polyline
            points={path.map((c) => center(size, c).join(',')).join(' ')}
            fill="none"
            stroke="var(--trail-edge)"
            strokeWidth="24"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <polyline
            points={path.map((c) => center(size, c).join(',')).join(' ')}
            fill="none"
            stroke="var(--trail)"
            strokeWidth="14"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {/* Things to sniff */}
      {puzzle.objects.map((o, i) => {
        const sniffed = props.sniffed?.has(i) ?? false;
        const value = OBJECT_INFO[o.kind].value;
        return (
          <g
            key={`o${o.cell}`}
            transform={`translate(${colOf(size, o.cell) * C} ${rowOf(size, o.cell) * C})`}
            className={sniffed ? 'thing thing--sniffed' : 'thing'}
          >
            <g className="thing-art">
              <Thing kind={o.kind} />
            </g>
            <g transform="translate(80 20)">
              <circle r="15" fill={sniffed ? 'var(--gold)' : '#fffdf7'} stroke="var(--ink)" strokeWidth="3" />
              <text y="6.5" textAnchor="middle" className="badge-text">
                {value}
              </text>
            </g>
            {sniffed && <Paw x={20} y={80} r={13} fill="var(--ink)" />}
          </g>
        );
      })}

      {/* Where you can step next */}
      {props.next &&
        [...props.next].map((cell) => {
          const [x, y] = center(size, cell);
          return <circle key={`n${cell}`} cx={x} cy={y} r="11" className="next-dot" />;
        })}

      {/* Sniff pops */}
      {props.pops?.map((p) => {
        const [x, y] = center(size, p.cell);
        return (
          <g key={p.id} transform={`translate(${x} ${y - 30})`}>
            <text className="pop" textAnchor="middle">
              {p.text}
            </text>
          </g>
        );
      })}

      {/* The dog */}
      {props.showDog !== false && (
        <g
          className="dog-pos"
          transform={`translate(${dx - C / 2} ${dy - C / 2})`}
          style={{ transform: `translate(${dx - C / 2}px, ${dy - C / 2}px)` }}
        >
          <g className="dog-bob">
            <Dog happy={props.happy ?? false} />
          </g>
        </g>
      )}
    </svg>
  );
}
