// The end-of-walk card: your score, the crowd's paw-print map, the top dogs
// and one perfect walk. One clear next step: comment, share or come back tomorrow.

import { useEffect, useState, type ReactElement } from 'react';
import { navigateTo, showShareSheet, showToast } from '@devvit/web/client';
import type { ArchiveEntry, DayStats, Me, MyWalk, ResultsResponse } from '../../shared/api.ts';
import { formatShort, weekdayName } from '../../shared/dates.ts';
import type { DogName } from '../../shared/names.ts';
import { OBJECT_INFO, type PublicPuzzle } from '../../shared/puzzle.ts';
import { formatSecs, rating, shareText } from '../../shared/share.ts';
import { api } from '../lib/api.ts';
import { track } from '../lib/track.ts';
import { Paw, Thing } from './Art.tsx';
import { MapView } from './MapView.tsx';

type Tab = 'crowd' | 'top' | 'perfect';

type Props = {
  puzzle: PublicPuzzle;
  dog: DogName;
  mine: MyWalk;
  me: Me;
  stats: DayStats;
  isToday: boolean;
  /** False for a walk finished while logged out (not saved yet). */
  saved: boolean;
  msToNext: number;
  subreddit: string | null;
  onClose: () => void;
  onLogin: () => void;
};

function untilText(ms: number): string {
  const mins = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function percentBelow(hist: Record<string, number>, score: number, walkers: number): number | null {
  if (walkers <= 1) return null;
  let below = 0;
  for (const [k, n] of Object.entries(hist)) if (Number(k) < score) below += n;
  return Math.round((100 * below) / (walkers - 1));
}

function Histogram({ hist, mine, par }: { hist: Record<string, number>; mine: number; par: number }): ReactElement | null {
  const scores = Object.keys(hist)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  if (scores.length === 0) return null;
  const lo = Math.min(...scores, mine);
  const hi = Math.max(par, ...scores);
  const max = Math.max(1, ...Object.values(hist));
  const bars: ReactElement[] = [];
  for (let s = lo; s <= hi; s++) {
    const n = hist[String(s)] ?? 0;
    bars.push(
      <div key={s} className={`bar ${s === mine ? 'bar--me' : ''} ${s === par ? 'bar--par' : ''}`} title={`${n} scored ${s}`}>
        <div className="bar-fill" style={{ height: `${n === 0 ? 0 : 12 + (88 * n) / max}%` }} />
        <span className="bar-label">{s === mine || s === par || s === lo ? s : ''}</span>
      </div>,
    );
  }
  return (
    <div className="histogram" role="img" aria-label={`Scores today from ${lo} to ${hi}. Yours is ${mine}.`}>
      {bars}
    </div>
  );
}

export function ResultSheet(props: Props): ReactElement {
  const { puzzle, mine, me, stats, isToday, saved } = props;
  const [results, setResults] = useState<ResultsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>('crowd');
  const [confirmShare, setConfirmShare] = useState(false);
  const [shared, setShared] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [flair, setFlair] = useState(me.flair);
  const [archive, setArchive] = useState<ArchiveEntry[]>([]);

  useEffect(() => {
    let alive = true;
    api
      .archive()
      .then((a) => {
        if (alive) setArchive(a.walks.filter((w) => w.date !== puzzle.date));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [puzzle.date]);

  useEffect(() => {
    let alive = true;
    api
      .results(!saved)
      .then((r) => {
        if (alive) setResults(r);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [saved]);

  const r = rating(mine.score, puzzle.par);
  const text = shareText({
    number: puzzle.number,
    weekday: weekdayName(puzzle.date),
    score: mine.score,
    par: puzzle.par,
    steps: mine.steps,
    leash: puzzle.leash,
    streak: isToday ? me.streak : 0,
  });
  const walkers = results?.walkers ?? stats.walkers;
  const pct = results ? percentBelow(results.histogram, mine.score, walkers) : null;
  const rank = results?.myRank ?? mine.rank;
  const firstPerfect = results?.stats.firstPerfect ?? stats.firstPerfect;

  const rates = results
    ? puzzle.objects.map((o, i) => ({ o, rate: walkers > 0 ? (results.sniffs[i] ?? 0) / walkers : 0 }))
    : [];
  const most = rates.length ? rates.reduce((a, b) => (b.rate > a.rate ? b : a)) : null;
  const least = rates.length ? rates.reduce((a, b) => (b.rate < a.rate ? b : a)) : null;

  const doShare = async (): Promise<void> => {
    setBusy(true);
    try {
      const res = await api.share();
      setShared(res.message);
      setConfirmShare(false);
      if (res.ok) track.action('comment_result');
    } catch (err) {
      setShared(err instanceof Error ? err.message : 'Could not post the comment.');
    } finally {
      setBusy(false);
    }
  };

  const doJoin = async (): Promise<void> => {
    setBusy(true);
    try {
      const res = await api.subscribe();
      setJoined(res.ok);
      showToast(res.message);
      if (res.ok) track.action('join_community');
    } catch {
      showToast('Could not join right now.');
    } finally {
      setBusy(false);
    }
  };

  const toggleFlair = async (): Promise<void> => {
    setBusy(true);
    try {
      const res = await api.flair(!flair);
      setFlair(res.flair);
      showToast(res.message);
      if (res.ok) track.action(res.flair ? 'flair_on' : 'flair_off');
    } catch {
      showToast('Could not change your flair right now.');
    } finally {
      setBusy(false);
    }
  };

  const doShareSheet = async (): Promise<void> => {
    try {
      await showShareSheet({
        title: `Sniffari #${puzzle.number}`,
        text: `${text}\nCan you out-sniff me?`,
        data: JSON.stringify({ kind: 'challenge', date: puzzle.date, score: mine.score, from: me.username ?? '' }),
      });
      track.action('share_sheet');
    } catch {
      showToast('Sharing is not available here.');
    }
  };

  return (
    <div className="result" role="dialog" aria-modal="true" aria-label="Your walk">
      <div className="result-scroll">
        <header className="result-head">
          <p className="eyebrow">
            Sniffari #{puzzle.number} · {puzzle.title} · {props.dog.name}'s walk
          </p>
          {r.paws === 5 && (
            <div className="burst" aria-hidden="true">
              {Array.from({ length: 10 }, (_, i) => (
                <svg key={i} viewBox="-12 -12 24 24" className="burst-paw" style={{ ['--a' as string]: `${i * 36}deg` }}>
                  <Paw x={0} y={0} r={10} fill="currentColor" />
                </svg>
              ))}
            </div>
          )}
          <div className="paws" aria-label={`${r.paws} of 5 paws`}>
            {[1, 2, 3, 4, 5].map((i) => (
              <svg key={i} viewBox="-12 -12 24 24" className={i <= r.paws ? 'paw on' : 'paw'} aria-hidden="true">
                <Paw x={0} y={0} r={10} fill="currentColor" />
              </svg>
            ))}
          </div>
          <h2 className="rating">{r.label}</h2>
          <p className="big-score">
            <strong>{mine.score}</strong>
            <span> / {puzzle.par}</span>
          </p>
          <p className="sub">
            {mine.score >= puzzle.par ? 'You found a perfect walk.' : `The perfect walk scores ${puzzle.par}.`} {mine.steps} of{' '}
            {puzzle.leash} steps{mine.secs !== null ? ` · ${formatSecs(mine.secs)}` : ''}
          </p>
          <div className="chips">
            {me.loggedIn && isToday && me.streak > 0 && <span className="chip chip--streak">{me.streak}-day streak</span>}
            {rank !== null && walkers > 0 && (
              <span className="chip">
                #{rank} of {walkers} {walkers === 1 ? 'walker' : 'walkers'}
              </span>
            )}
            {pct !== null && <span className="chip">Out-sniffed {pct}%</span>}
            {!isToday && <span className="chip chip--muted">Earlier walk: no streak</span>}
          </div>
          {firstPerfect && <p className="first-perfect">First perfect walk today: u/{firstPerfect}</p>}
        </header>

        {!saved && (
          <div className="callout">
            <p>
              <strong>Log in to save this walk.</strong> Your score goes on today's leaderboard and starts your streak. We keep this walk on
              this device until you do.
            </p>
            <button className="btn btn--primary" onClick={props.onLogin}>
              Log in to save
            </button>
          </div>
        )}

        <div className="tabs" role="tablist">
          {(
            [
              ['crowd', 'Crowd map'],
              ['top', 'Top dogs'],
              ['perfect', 'Perfect walk'],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'tab on' : 'tab'} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        <section className="tab-panel">
          {failed && <p className="fine">Could not load today's results. Your walk is saved.</p>}
          {!results && !failed && <p className="fine">Fetching the neighbourhood gossip…</p>}
          {results && tab === 'crowd' && (
            <>
              <MapView
                puzzle={puzzle}
                label="Where everyone walked today: brighter squares were walked by more dogs."
                heat={results.heat}
                showDog={false}
                className="map--panel"
              />
              <p className="caption">
                Paw prints of {walkers} {walkers === 1 ? 'dog' : 'dogs'} today. Brighter squares were walked more.
              </p>
              <Histogram hist={results.histogram} mine={mine.score} par={puzzle.par} />
              {most && least && walkers > 1 && (
                <ul className="facts">
                  <li>
                    <svg viewBox="0 0 100 100" className="mini" aria-hidden="true">
                      <Thing kind={most.o.kind} />
                    </svg>
                    Most sniffed: {OBJECT_INFO[most.o.kind].name.toLowerCase()} ({Math.round(most.rate * 100)}%)
                  </li>
                  <li>
                    <svg viewBox="0 0 100 100" className="mini" aria-hidden="true">
                      <Thing kind={least.o.kind} />
                    </svg>
                    Most missed: {OBJECT_INFO[least.o.kind].name.toLowerCase()} ({Math.round(least.rate * 100)}% found it)
                  </li>
                </ul>
              )}
            </>
          )}
          {results && tab === 'top' && (
            <ol className="leaders">
              {results.leaderboard.length === 0 && <li className="fine">No saved walks yet today.</li>}
              {results.leaderboard.map((row) => (
                <li key={row.username} className={row.me ? 'me' : ''}>
                  <span className="rank">{row.rank}</span>
                  <span className="name">u/{row.username}</span>
                  <span className="score">{row.score}</span>
                  <span className="meta">
                    {row.steps} steps · {formatSecs(row.secs)}
                  </span>
                </li>
              ))}
              {results.myRank !== null && results.myRank > results.leaderboard.length && (
                <li className="me">
                  <span className="rank">{results.myRank}</span>
                  <span className="name">You</span>
                  <span className="score">{mine.score}</span>
                  <span className="meta">
                    {mine.steps} steps · {formatSecs(mine.secs)}
                  </span>
                </li>
              )}
            </ol>
          )}
          {results && tab === 'perfect' && (
            <>
              <MapView
                puzzle={puzzle}
                label="Your walk in orange and one perfect walk in gold dots."
                path={mine.path}
                ghost={results.perfectRoute}
                showDog={false}
                className="map--panel"
              />
              <p className="caption">Orange: your walk. Gold dots: one perfect walk (there can be others).</p>
            </>
          )}
        </section>

        <section className="actions">
          {saved && me.loggedIn && !confirmShare && !shared && (
            <button className="btn btn--primary" onClick={() => setConfirmShare(true)}>
              Comment my result
            </button>
          )}
          {confirmShare && (
            <div className="share-preview">
              <p className="fine">This reply goes in the pinned results thread, from your account (u/{me.username}):</p>
              <blockquote>{text}</blockquote>
              <div className="row-actions">
                <button className="btn btn--ghost" onClick={() => setConfirmShare(false)} disabled={busy}>
                  Cancel
                </button>
                <button className="btn btn--primary" onClick={() => void doShare()} disabled={busy}>
                  Post as u/{me.username}
                </button>
              </div>
            </div>
          )}
          {shared && <p className="fine done">{shared}</p>}
          <div className="row-actions">
            <button className="btn btn--ghost" onClick={() => void doShareSheet()}>
              Share
            </button>
            {me.loggedIn && !joined && props.subreddit && (
              <button className="btn btn--ghost" onClick={() => void doJoin()} disabled={busy}>
                Join r/{props.subreddit}
              </button>
            )}
          </div>
          {saved && me.loggedIn && props.subreddit && (
            <button className="switch" role="switch" aria-checked={flair} onClick={() => void toggleFlair()} disabled={busy}>
              <span className="switch-track" aria-hidden="true">
                <span className="switch-knob" />
              </span>
              <span>Show my streak as user flair in r/{props.subreddit}</span>
            </button>
          )}
          {isToday && (
            <p className="name-call">
              <strong>Name tomorrow's dog.</strong> Leave a comment on this post that is just a name. The top-voted name at 00:00 UTC
              walks tomorrow.
            </p>
          )}
          <p className="next-walk">
            {isToday ? `A new neighbourhood in ${untilText(props.msToNext)}.` : "Today's walk is in a newer post."}
          </p>
          <button className="btn btn--link" onClick={props.onClose}>
            Back to the map
          </button>
        </section>

        {archive.length > 0 && props.subreddit && (
          <section className="archive" aria-label="Earlier walks">
            <h3>Earlier walks</h3>
            <ul>
              {archive.map((w) => (
                <li key={w.date}>
                  <button
                    className="archive-item"
                    onClick={() => navigateTo(`https://www.reddit.com/r/${props.subreddit}/comments/${w.postId.replace(/^t3_/, '')}`)}
                  >
                    <span className="archive-num">#{w.number}</span>
                    <span className="archive-title">{w.title}</span>
                    <span className="archive-meta">{w.walked ? 'walked' : formatShort(w.date)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
