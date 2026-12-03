// Hand-drawn SVG pieces. Every piece is drawn in a 100 x 100 cell whose
// top-left corner is (0, 0); MapView translates them into place.

import type { ReactElement } from 'react';
import type { ObjectKind } from '../../shared/puzzle.ts';

export function Thing({ kind }: { kind: ObjectKind }): ReactElement {
  switch (kind) {
    case 'lamp':
      return (
        <g>
          <circle cx="50" cy="50" r="34" fill="var(--lamp-glow)" opacity="0.55" />
          <ellipse cx="54" cy="62" rx="14" ry="6" fill="#000" opacity="0.15" />
          <rect x="46" y="36" width="8" height="28" rx="3" fill="#3b3f4a" />
          <circle cx="50" cy="34" r="13" fill="#3b3f4a" />
          <circle cx="50" cy="34" r="8.5" fill="#ffd66b" />
          <circle cx="47" cy="31" r="3" fill="#fff6d5" />
        </g>
      );
    case 'bench':
      return (
        <g>
          <ellipse cx="52" cy="66" rx="32" ry="7" fill="#000" opacity="0.13" />
          <rect x="18" y="30" width="64" height="11" rx="3" fill="#a0612f" />
          <rect x="18" y="44" width="64" height="11" rx="3" fill="#b8733a" />
          <rect x="18" y="58" width="64" height="8" rx="3" fill="#8a5226" />
          <rect x="22" y="27" width="6" height="42" rx="2" fill="#5b3a1f" />
          <rect x="72" y="27" width="6" height="42" rx="2" fill="#5b3a1f" />
        </g>
      );
    case 'tree':
      return (
        <g>
          <ellipse cx="56" cy="60" rx="34" ry="30" fill="#000" opacity="0.14" />
          <circle cx="50" cy="48" r="36" fill="#3f8f45" />
          <circle cx="38" cy="40" r="18" fill="#56a85a" />
          <circle cx="62" cy="36" r="13" fill="#56a85a" />
          <circle cx="56" cy="60" r="15" fill="#4c9c50" />
          <circle cx="36" cy="36" r="6" fill="#7cc27a" />
        </g>
      );
    case 'flowers':
      return (
        <g>
          <rect x="14" y="20" width="72" height="62" rx="18" fill="#5e9f4a" />
          <rect x="18" y="24" width="64" height="54" rx="15" fill="#6fb257" />
          <Flower x={34} y={38} petal="#ff8fb1" />
          <Flower x={64} y={36} petal="#ffd23f" />
          <Flower x={48} y={62} petal="#ffffff" />
          <Flower x={72} y={62} petal="#ff8fb1" />
          <Flower x={28} y={64} petal="#c9a7ff" />
        </g>
      );
    case 'hydrant':
      return (
        <g>
          <ellipse cx="54" cy="62" rx="24" ry="9" fill="#000" opacity="0.15" />
          <rect x="22" y="44" width="56" height="14" rx="6" fill="#b3261e" />
          <circle cx="50" cy="50" r="22" fill="#d7372f" />
          <circle cx="50" cy="50" r="14" fill="#b3261e" />
          <circle cx="50" cy="50" r="6" fill="#ffcf5a" />
          <rect x="18" y="45" width="8" height="12" rx="3" fill="#8f1d17" />
          <rect x="74" y="45" width="8" height="12" rx="3" fill="#8f1d17" />
        </g>
      );
    case 'bin':
      return (
        <g>
          <ellipse cx="54" cy="66" rx="26" ry="8" fill="#000" opacity="0.15" />
          <circle cx="50" cy="50" r="28" fill="#5d7f70" />
          <circle cx="50" cy="50" r="23" fill="#8fb5a3" />
          <circle cx="50" cy="50" r="16" fill="#3f564b" />
          <rect x="42" y="20" width="16" height="7" rx="3.5" fill="#3f564b" />
          <path d="M41 47 l9 -7 l5 9 z" fill="#f4e6c8" />
          <rect x="51" y="50" width="11" height="7" rx="2" fill="#e85d4a" transform="rotate(18 56 53)" />
          <circle cx="44" cy="57" r="3.5" fill="#f0c05a" />
        </g>
      );
    case 'pup':
      return (
        <g>
          <ellipse cx="52" cy="76" rx="26" ry="7" fill="#000" opacity="0.14" />
          <path d="M24 34 q-6 22 6 34 q8 -10 8 -26 z" fill="#3a2f2a" />
          <path d="M76 34 q6 22 -6 34 q-8 -10 -8 -26 z" fill="#3a2f2a" />
          <circle cx="50" cy="50" r="25" fill="#f1ede6" />
          <circle cx="60" cy="40" r="9" fill="#3a2f2a" opacity="0.85" />
          <ellipse cx="50" cy="62" rx="12" ry="9" fill="#fff" />
          <circle cx="41" cy="47" r="3.6" fill="#1f1a17" />
          <circle cx="59" cy="47" r="3.6" fill="#1f1a17" />
          <circle cx="42" cy="46" r="1.1" fill="#fff" />
          <circle cx="60" cy="46" r="1.1" fill="#fff" />
          <ellipse cx="50" cy="58" rx="5" ry="3.6" fill="#1f1a17" />
          <path d="M45 65 q5 4 10 0" stroke="#1f1a17" strokeWidth="2" fill="none" strokeLinecap="round" />
          <rect x="35" y="72" width="30" height="6" rx="3" fill="#2f7bd8" />
        </g>
      );
    case 'cart':
      return (
        <g>
          <ellipse cx="54" cy="68" rx="34" ry="10" fill="#000" opacity="0.15" />
          <rect x="22" y="52" width="56" height="22" rx="5" fill="#f2a93b" />
          <circle cx="30" cy="76" r="6" fill="#3b3f4a" />
          <circle cx="70" cy="76" r="6" fill="#3b3f4a" />
          <g transform="translate(50 42)">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <path
                key={i}
                d="M0 0 L34 0 A34 34 0 0 1 24.04 24.04 Z"
                transform={`rotate(${i * 45})`}
                fill={i % 2 === 0 ? '#e8590c' : '#fff4e2'}
              />
            ))}
            <circle r="4" fill="#9c3c08" />
          </g>
        </g>
      );
  }
}

function Flower({ x, y, petal }: { x: number; y: number; petal: string }): ReactElement {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 5} cy={Math.sin((a * Math.PI) / 180) * 5} r="4.6" fill={petal} />
      ))}
      <circle r="3.4" fill="#f2b705" />
    </g>
  );
}

/** The player's dog, drawn facing the viewer. */
export function Dog({ happy }: { happy: boolean }): ReactElement {
  return (
    <g>
      <ellipse cx="50" cy="84" rx="28" ry="7" fill="#000" opacity="0.18" />
      <path d="M22 30 q-10 26 4 40 q10 -10 10 -32 z" fill="#8a4f22" />
      <path d="M78 30 q10 26 -4 40 q-10 -10 -10 -32 z" fill="#8a4f22" />
      <circle cx="50" cy="50" r="28" fill="#d9944a" />
      <ellipse cx="50" cy="64" rx="15" ry="11" fill="#f6dcb4" />
      <circle cx="40" cy="45" r="4.2" fill="#1f1a17" />
      <circle cx="60" cy="45" r="4.2" fill="#1f1a17" />
      <circle cx="41.2" cy="43.8" r="1.4" fill="#fff" />
      <circle cx="61.2" cy="43.8" r="1.4" fill="#fff" />
      <ellipse cx="50" cy="58" rx="6" ry="4.4" fill="#1f1a17" />
      {happy ? (
        <path d="M44 66 q6 8 12 0 q-6 3 -12 0" fill="#e85d6f" />
      ) : (
        <path d="M44 66 q6 4 12 0" stroke="#1f1a17" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      )}
      <rect x="32" y="76" width="36" height="7" rx="3.5" fill="var(--accent)" />
      <circle cx="50" cy="83" r="4" fill="#ffd23f" />
    </g>
  );
}

/** The doormat at home: start and finish. */
export function Doormat(): ReactElement {
  return (
    <g>
      <rect x="14" y="22" width="72" height="56" rx="10" fill="#9b4d2c" />
      <rect x="20" y="28" width="60" height="44" rx="7" fill="none" stroke="#c77a4c" strokeWidth="3" strokeDasharray="5 4" />
      <path d="M50 36 L66 50 L62 50 L62 64 L38 64 L38 50 L34 50 Z" fill="#f6dcb4" />
      <rect x="46" y="54" width="8" height="10" fill="#9b4d2c" />
    </g>
  );
}

/** A small paw print, used for the trail ends and the legend. */
export function Paw({ x, y, r, fill }: { x: number; y: number; r: number; fill: string }): ReactElement {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 10})`} fill={fill}>
      <ellipse cx="0" cy="3" rx="5.2" ry="4.4" />
      <circle cx="-5.6" cy="-3" r="2.2" />
      <circle cx="-2" cy="-6.4" r="2.2" />
      <circle cx="2" cy="-6.4" r="2.2" />
      <circle cx="5.6" cy="-3" r="2.2" />
    </g>
  );
}
