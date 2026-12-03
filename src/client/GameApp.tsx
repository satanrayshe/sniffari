import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { context, getShareData, showLoginPrompt, showToast } from '@devvit/web/client';
import type { DayStats, Me, MyWalk, StateResponse } from '../shared/api.ts';
import { formatShort } from '../shared/dates.ts';
import { OBJECT_INFO, colOf, isWalkable, rowOf, type PublicPuzzle } from '../shared/puzzle.ts';
import { Dog } from './components/Art.tsx';
import { MapView } from './components/MapView.tsx';
import { ResultSheet } from './components/ResultSheet.tsx';
import { ConfirmFinish, HelpSheet } from './components/Sheets.tsx';
import { api } from './lib/api.ts';
import { storage } from './lib/storage.ts';
import { track } from './lib/track.ts';
import { useWalk, type StepEvent } from './lib/useWalk.ts';

type Tip = 'walk' | 'sniff' | 'leash' | 'home' | null;

/** A friend's score passed along in a shared link, if any. Untrusted: only shown as text. */
function readChallenge(date: string, me: string | null): { from: string; score: number } | null {
  try {
    const raw = getShareData();
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const from = Reflect.get(v, 'from');
    const score = Reflect.get(v, 'score');
    if (Reflect.get(v, 'kind') !== 'challenge' || Reflect.get(v, 'date') !== date) return null;
    if (typeof from !== 'string' || !/^[A-Za-z0-9_-]{3,20}$/.test(from) || from === me) return null;
    if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 99) return null;
    return { from, score };
  } catch {
    return null;
  }
}

const TIP_TEXT: Record<Exclude<Tip, null>, string> = {
  walk: 'Tap a glowing square next to your dog, or drag, to start the walk.',
  sniff: 'Sniff! Walking beside a thing sniffs it. Bigger badge, more points.',
  leash: 'The leash is getting short. Faded squares are too far to make it home in time.',
  home: 'Back on the doormat. Finish now, or keep walking if you have leash left.',
};

export function GameApp(): ReactElement {
  const [state, setState] = useState<StateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .state()
      .then((s) => {
        setError(null);
        setState(s);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load the walk.'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <div className="app app--center" data-theme="park">
        <svg viewBox="0 0 100 100" className="loading-dog" aria-hidden="true">
          <Dog happy={false} />
        </svg>
        <p className="error-text">{error}</p>
        <button
          className="btn btn--primary"
          onClick={() => {
            setError(null);
            load();
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  if (!state) {
    return (
      <div className="app app--center" data-theme="park" aria-busy="true">
        <svg viewBox="0 0 100 100" className="loading-dog" aria-hidden="true">
          <Dog happy />
        </svg>
        <p className="fine">Clipping on the leash…</p>
      </div>
    );
  }
  return <Play initial={state} />;
}

export function Play({ initial }: { initial: StateResponse }): ReactElement {
  const puzzle: PublicPuzzle = initial.puzzle;
  const dog = initial.dog;
  const date = puzzle.date;
  const [me, setMe] = useState<Me>(initial.me);
  const [stats, setStats] = useState<DayStats>(initial.stats);
  const [mine, setMine] = useState<MyWalk | null>(initial.mine);
  const [saved, setSaved] = useState<boolean>(initial.mine !== null);
  const [showResult, setShowResult] = useState<boolean>(initial.mine !== null);
  const [help, setHelp] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState<Tip>(() => (initial.mine || storage.tipsDone() ? null : 'walk'));
  const [message, setMessage] = useState('');
  const [sniffing, setSniffing] = useState(false);
  const [challenge] = useState(() => readChallenge(date, initial.me.username));
  const seenTips = useRef(new Set<Tip>());
  const started = useRef(false);
  const dragging = useRef(false);

  const draft = useMemo(() => initial.mine?.path ?? storage.loadDraft(date), [initial.mine, date]);
  const onChange = useCallback((p: number[]) => storage.saveDraft(date, p), [date]);
  const walk = useWalk(puzzle, draft, onChange);
  const done = mine !== null;

  // A walk finished while logged out is saved as soon as the player is logged in.
  useEffect(() => {
    if (!me.loggedIn || mine) return;
    const pending = storage.loadPending(date);
    if (!pending) return;
    let alive = true;
    api
      .finish(pending)
      .then((res) => {
        if (!alive) return;
        storage.clearPending(date);
        storage.clearDraft(date);
        walk.setPath(res.mine.path);
        setMine(res.mine);
        setMe(res.me);
        setStats(res.stats);
        setSaved(true);
        setShowResult(true);
      })
      .catch(() => storage.clearPending(date));
    return () => {
      alive = false;
    };
    // Runs once on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    track.ready();
  }, []);

  const showTip = useCallback((t: Exclude<Tip, null>) => {
    if (storage.tipsDone() || seenTips.current.has(t)) return;
    seenTips.current.add(t);
    setTip(t);
  }, []);

  const afterMove = useCallback(
    (ev: StepEvent | null, cell?: number) => {
      if (!ev) return;
      if (ev.kind === 'blocked') {
        if (cell !== undefined && !isWalkable(puzzle, cell)) {
          const o = puzzle.objects.find((x) => x.cell === cell);
          setMessage(
            o
              ? `${OBJECT_INFO[o.kind].name}: ${OBJECT_INFO[o.kind].value} ${OBJECT_INFO[o.kind].value === 1 ? 'point' : 'points'}. Walk beside it to sniff it.`
              : 'The dog cannot walk there.',
          );
        } else {
          setMessage('Too far: the dog would not make it home on this leash.');
        }
        return;
      }
      if (ev.kind === 'step' || ev.kind === 'home') {
        if (!started.current) {
          started.current = true;
          track.start();
          if (me.loggedIn) void api.start().catch(() => undefined);
        }
        if (tip === 'walk') setTip(null);
      }
      const left = puzzle.leash - ev.result.steps;
      if (ev.sniffedNow.length > 0) {
        const names = ev.sniffedNow
          .map((i) => puzzle.objects[i])
          .filter((o) => o !== undefined)
          .map((o) => `${OBJECT_INFO[o.kind].name.toLowerCase()} +${OBJECT_INFO[o.kind].value}`);
        setMessage(`${dog.name} sniffed the ${names.join(' and the ')}. ${ev.result.score} points, ${left} steps left.`);
        track.progress(ev.result.score, puzzle.par);
        showTip('sniff');
        setSniffing(true);
        window.setTimeout(() => setSniffing(false), 700);
      } else if (ev.kind === 'undo') {
        setMessage(`Stepped back. ${left} steps left.`);
      } else if (ev.kind === 'clear') {
        setMessage('Back at the door with the full leash.');
      } else if (ev.result.atHome && ev.result.steps > 0) {
        setMessage(`Home with ${ev.result.score} points. Finish, or keep walking.`);
        showTip('home');
      } else {
        const r = rowOf(puzzle.size, ev.result.end) + 1;
        const c = colOf(puzzle.size, ev.result.end) + 1;
        setMessage(`Row ${r}, column ${c}. ${left} steps left.`);
      }
      if (!ev.result.atHome && left > 0 && left <= 4 && ev.kind === 'step') showTip('leash');
    },
    [puzzle, me.loggedIn, tip, showTip, dog.name],
  );

  const onCellDown = useCallback(
    (cell: number) => {
      if (done) return;
      if (cell === walk.result.end) {
        dragging.current = true;
        return;
      }
      const ev = walk.stepTo(cell);
      afterMove(ev, cell);
      dragging.current = ev !== null && ev.kind !== 'blocked';
    },
    [done, walk, afterMove],
  );

  const onCellEnter = useCallback(
    (cell: number) => {
      if (done || !dragging.current || cell === walk.result.end) return;
      const end = walk.result.end;
      const dist = Math.abs(rowOf(puzzle.size, cell) - rowOf(puzzle.size, end)) + Math.abs(colOf(puzzle.size, cell) - colOf(puzzle.size, end));
      if (dist > 2 || !isWalkable(puzzle, cell)) return;
      const ev = walk.stepTo(cell);
      if (ev && ev.kind !== 'blocked') afterMove(ev, cell);
    },
    [done, walk, afterMove, puzzle],
  );

  const finish = useCallback(
    async (confirmed: boolean) => {
      const r = walk.result;
      if (!r.atHome || walk.path.length < 2 || busy) return;
      if (r.score < puzzle.par && !confirmed) {
        setConfirm(true);
        return;
      }
      setConfirm(false);
      setBusy(true);
      try {
        if (!me.loggedIn) {
          storage.savePending(date, walk.path);
          setMine({ path: walk.path, score: r.score, steps: r.steps, secs: null, perfect: r.score >= puzzle.par, rank: null });
          setSaved(false);
        } else {
          const res = await api.finish(walk.path);
          setMine(res.mine);
          setMe(res.me);
          setStats(res.stats);
          setSaved(true);
          walk.setPath(res.mine.path);
          storage.clearDraft(date);
          if (!res.recorded) showToast('Your first finished walk today is the one that counts.');
        }
        storage.markTipsDone();
        setTip(null);
        track.finished(r.score, puzzle.par);
        setShowResult(true);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not save the walk.');
      } finally {
        setBusy(false);
      }
    },
    [walk, busy, puzzle.par, me.loggedIn, date],
  );

  // Keyboard play.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (help || confirm || showResult || done) return;
      // Let focused buttons handle Enter and Space themselves.
      const onControl = e.target instanceof HTMLElement && e.target.closest('button, a, input, textarea') !== null;
      if (onControl && (e.key === 'Enter' || e.key === ' ')) return;
      const end = walk.result.end;
      const size = puzzle.size;
      let target: number | null = null;
      if (e.key === 'ArrowUp' && rowOf(size, end) > 0) target = end - size;
      else if (e.key === 'ArrowDown' && rowOf(size, end) < size - 1) target = end + size;
      else if (e.key === 'ArrowLeft' && colOf(size, end) > 0) target = end - 1;
      else if (e.key === 'ArrowRight' && colOf(size, end) < size - 1) target = end + 1;
      if (target !== null) {
        e.preventDefault();
        afterMove(walk.stepTo(target), target);
      } else if (e.key === 'Backspace' || e.key === 'z') {
        afterMove(walk.undo());
      } else if (e.key === 'h' || e.key === 'H') {
        afterMove(walk.walkHome());
      } else if (e.key === 'Enter') {
        void finish(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [help, confirm, showResult, done, walk, puzzle.size, afterMove, finish]);

  const r = walk.result;
  const left = walk.stepsLeft;
  const tight = !r.atHome && left - walk.homeSteps <= 2;
  const subreddit = context.subredditName ?? null;
  const msToNext = initial.nextWalkAt - initial.now;

  return (
    <div className="app app--game" data-theme={puzzle.theme}>
      <header className="topbar">
        <div className="brand">
          <svg viewBox="0 0 100 100" className="brand-dog" aria-hidden="true">
            <Dog happy />
          </svg>
          <div>
            <h1>Sniffari</h1>
            <p>
              #{puzzle.number} · {puzzle.title}
            </p>
          </div>
        </div>
        <button className="icon-btn" onClick={() => setHelp(true)} aria-label="How to play">
          ?
        </button>
      </header>

      {challenge && !done && (
        <p className="banner banner--challenge">
          u/{challenge.from} scored {challenge.score} on this walk. Can you out-sniff them?
        </p>
      )}
      {!initial.isToday && <p className="banner">This walk is from {formatShort(date)}. Finishing it counts for that day, not your streak.</p>}

      <section className="meters" aria-label="Walk status">
        <div className="meter-score">
          <span className="label">{dog.name}'s sniffs</span>
          <strong>{r.score}</strong>
          <span className="of">/ {puzzle.par} best</span>
        </div>
        <div className={`meter-leash ${tight ? 'tight' : ''}`}>
          <div className="leash-text">
            <span className="label">Leash</span>
            <span>
              <strong>{left}</strong> of {puzzle.leash} steps left
            </span>
          </div>
          <div className="leash-bar" aria-hidden="true">
            <div className="leash-fill" style={{ width: `${(100 * left) / puzzle.leash}%` }} />
            <div className="leash-home" style={{ width: `${(100 * Math.min(walk.homeSteps, left)) / puzzle.leash}%` }} />
          </div>
        </div>
      </section>

      <main className="board-wrap">
        <div className="board">
          <MapView
            puzzle={puzzle}
            label={`Neighbourhood map, ${puzzle.size} by ${puzzle.size}. Use the arrow keys to walk.`}
            path={walk.path}
            sniffed={walk.sniffed}
            reach={done ? null : walk.reach}
            next={done ? new Set() : walk.next}
            pops={walk.pops}
            happy={sniffing || (r.atHome && r.steps > 0)}
            onCellDown={done ? undefined : onCellDown}
            onCellEnter={onCellEnter}
            onRelease={() => {
              dragging.current = false;
            }}
          />
        </div>
        {tip && (
          <div className="tip" role="note">
            <p>{TIP_TEXT[tip]}</p>
            <button className="btn btn--link" onClick={() => setTip(null)}>
              Got it
            </button>
          </div>
        )}
        <p className={tip ? 'status sr-only' : 'status'} aria-live="polite">
          {message ||
            (done
              ? 'Your walk is in. Come back tomorrow for a new neighbourhood.'
              : walk.path.length < 2
                ? `${dog.name} is ready by the door with ${left} steps of leash.`
                : r.atHome
                  ? `Home with ${r.score} points. Finish, or keep walking.`
                  : `${left} steps left · home is ${walk.homeSteps} ${walk.homeSteps === 1 ? 'step' : 'steps'} away`)}
        </p>
      </main>

      <footer className="controls">
        {done ? (
          <button className="btn btn--primary btn--wide" onClick={() => setShowResult(true)}>
            See today's results
          </button>
        ) : (
          <>
            <button className="btn btn--ghost" onClick={() => afterMove(walk.undo())} disabled={walk.path.length < 2}>
              Undo
            </button>
            <button className="btn btn--ghost" onClick={() => afterMove(walk.clear())} disabled={walk.path.length < 2}>
              Restart
            </button>
            {r.atHome ? (
              <button className="btn btn--primary btn--grow" onClick={() => void finish(false)} disabled={walk.path.length < 2 || busy}>
                Finish walk
              </button>
            ) : (
              <button className="btn btn--accent btn--grow" onClick={() => afterMove(walk.walkHome())}>
                Walk home ({walk.homeSteps})
              </button>
            )}
          </>
        )}
      </footer>
      {!me.loggedIn && !done && (
        <p className="guest">
          Playing as a guest.{' '}
          <button className="btn btn--link" onClick={() => showLoginPrompt()}>
            Log in
          </button>{' '}
          to save walks and streaks.
        </p>
      )}

      {help && <HelpSheet leash={puzzle.leash} par={puzzle.par} dog={dog} onClose={() => setHelp(false)} />}
      {confirm && <ConfirmFinish score={r.score} par={puzzle.par} onKeep={() => setConfirm(false)} onFinish={() => void finish(true)} />}
      {showResult && mine && (
        <ResultSheet
          puzzle={puzzle}
          dog={dog}
          mine={mine}
          me={me}
          stats={stats}
          isToday={initial.isToday}
          saved={saved}
          msToNext={msToNext}
          subreddit={subreddit}
          onClose={() => setShowResult(false)}
          onLogin={() => showLoginPrompt()}
        />
      )}
    </div>
  );
}
