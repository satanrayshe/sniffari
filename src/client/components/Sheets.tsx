// Help sheet and the "finish now?" check.

import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import type { DogName } from '../../shared/names.ts';
import { OBJECT_INFO, OBJECT_KINDS } from '../../shared/puzzle.ts';
import { Doormat, Thing } from './Art.tsx';

export function Sheet({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div
        ref={ref}
        className={`sheet ${wide ? 'sheet--wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

function Mini({ children }: { children: ReactNode }): ReactElement {
  return (
    <svg viewBox="0 0 100 100" className="mini" aria-hidden="true">
      {children}
    </svg>
  );
}

export function HelpSheet({
  leash,
  par,
  dog,
  onClose,
}: {
  leash: number;
  par: number;
  dog: DogName;
  onClose: () => void;
}): ReactElement {
  return (
    <Sheet title="How to walk" onClose={onClose}>
      <ol className="rules">
        <li>
          <strong>Walk.</strong> Tap or drag to squares next to your dog. Tap further away and the dog takes the short way there.
        </li>
        <li>
          <strong>Sniff.</strong> Stepping on a square that touches a thing (above, below, left or right) sniffs it once. The badge shows its
          points.
        </li>
        <li>
          <strong>Mind the leash.</strong> You have {leash} steps today. Mud costs 2. Faded squares are too far to make it home in time.
        </li>
        <li>
          <strong>Get home.</strong> End on the doormat and press <em>Finish walk</em>. The best walk today scores {par}.
        </li>
      </ol>
      <h3>Points</h3>
      <ul className="legend">
        {OBJECT_KINDS.map((k) => (
          <li key={k}>
            <Mini>
              <Thing kind={k} />
            </Mini>
            <span>{OBJECT_INFO[k].name}</span>
            <b>{OBJECT_INFO[k].value}</b>
          </li>
        ))}
        <li>
          <Mini>
            <Doormat />
          </Mini>
          <span>Home (start and finish)</span>
          <b>·</b>
        </li>
      </ul>
      <h3>Today's dog</h3>
      <p>
        <strong>{dog.name}</strong>
        {dog.by ? `, named by u/${dog.by} in yesterday's comments.` : '.'} Name tomorrow's dog: leave a comment on today's post that is
        just a name. The top-voted name at 00:00 UTC walks tomorrow.
      </p>
      <p className="fine">
        One finished walk a day counts for the leaderboard and your streak. A new neighbourhood appears every day at 00:00 UTC.
        Keys: arrows walk, Backspace undoes, H heads home, Enter finishes.
      </p>
    </Sheet>
  );
}

export function ConfirmFinish({
  score,
  par,
  onKeep,
  onFinish,
}: {
  score: number;
  par: number;
  onKeep: () => void;
  onFinish: () => void;
}): ReactElement {
  return (
    <Sheet title="Finish this walk?" onClose={onKeep}>
      <p className="confirm-text">
        You have <strong>{score}</strong> sniff points. The best walk today gets <strong>{par}</strong>. Your first finished walk is the
        one that counts.
      </p>
      <div className="row-actions">
        <button className="btn btn--ghost" onClick={onKeep}>
          Keep planning
        </button>
        <button className="btn btn--primary" onClick={onFinish}>
          Finish walk
        </button>
      </div>
    </Sheet>
  );
}
