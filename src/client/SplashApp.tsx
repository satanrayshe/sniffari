// The launch screen shown in the feed. Light and tap-only: no scrolling,
// no gestures, one clear button that opens the game.

import { useEffect, useState, type ReactElement, type MouseEvent } from 'react';
import { requestExpandedMode } from '@devvit/web/client';
import type { StateResponse } from '../shared/api.ts';
import { formatShort } from '../shared/dates.ts';
import { rating } from '../shared/share.ts';
import { Dog } from './components/Art.tsx';
import { MapView } from './components/MapView.tsx';
import { storage } from './lib/storage.ts';

export function SplashApp(): ReactElement {
  const [state, setState] = useState<StateResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/api/state')
      .then((r) => (r.ok ? (r.json() as Promise<StateResponse>) : Promise.reject(new Error(String(r.status)))))
      .then(setState)
      .catch(() => setFailed(true));
  }, []);

  const open = (e: MouseEvent<HTMLButtonElement>): void => {
    try {
      requestExpandedMode(e.nativeEvent, 'game');
    } catch (err) {
      console.error('Could not open the game', err);
    }
  };

  const p = state?.puzzle;
  const mine = state?.mine ?? null;
  const draft = p ? storage.loadDraft(p.date) : null;
  const inProgress = !mine && draft !== null && draft.length > 1;
  const label = mine ? 'See your walk' : inProgress ? 'Continue your walk' : "Start today's walk";

  return (
    <div className="app app--splash" data-theme={p?.theme ?? 'park'}>
      <header className="splash-head">
        <svg viewBox="0 0 100 100" className="brand-dog" aria-hidden="true">
          <Dog happy />
        </svg>
        <div className="splash-title">
          <h1>Sniffari</h1>
          <p>The daily dog-walk puzzle</p>
        </div>
        {state && state.me.streak > 0 && <span className="chip chip--streak">{state.me.streak}-day streak</span>}
      </header>

      <div className="splash-map">
        {p ? (
          <MapView puzzle={p} label={`Preview of walk ${p.number}: ${p.title}`} path={mine?.path ?? []} className="map--thumb" />
        ) : (
          <div className="map-skeleton" aria-hidden="true" />
        )}
      </div>

      <div className="splash-info">
        {p ? (
          <>
            <p className="splash-day">
              #{p.number} · {p.title}
              {state && !state.isToday ? ` (${formatShort(p.date)})` : ''}
            </p>
            {state && (
              <p className="splash-dog">
                Today's dog: <strong>{state.dog.name}</strong>
                {state.dog.by ? `, named by u/${state.dog.by}` : ''}
              </p>
            )}
            {mine ? (
              <p className="splash-line">
                You scored <strong>{mine.score}</strong> of {p.par}: {rating(mine.score, p.par).label.toLowerCase()}
                {mine.rank ? `, #${mine.rank} today` : ''}.
              </p>
            ) : (
              <>
                <p className="splash-line">Walk beside things to sniff them. Get home before the leash runs out.</p>
                <p className="splash-crowd">
                  {p.objects.length} things · {p.leash}-step leash · best walk {p.par} points
                </p>
              </>
            )}
            <p className="splash-crowd">
              {state && state.stats.walkers > 0
                ? `${state.stats.walkers} ${state.stats.walkers === 1 ? 'dog has' : 'dogs have'} walked here today`
                : 'Be the first dog out today'}
            </p>
          </>
        ) : (
          <p className="splash-line">{failed ? 'Could not load the map. Tap to try in full view.' : 'Sniffing out today’s neighbourhood…'}</p>
        )}
      </div>

      <button className="btn btn--primary btn--wide splash-go" onClick={open}>
        {label}
      </button>
    </div>
  );
}
