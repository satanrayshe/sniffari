// Local preview of the Sniffari client outside Reddit.
//
// Devvit's backend only runs on Reddit, so this page fakes it: /api/* calls
// are answered in the browser by the real server core (src/server/core) on an
// in-memory store. The sample players below are made up for local screenshots
// and video captures, and are labelled as sample data wherever they are used.
//
//   ?scene=splash | splash-done | tutorial | play | help | confirm | result | top | perfect | guest
//   &date=YYYY-MM-DD   (default: today, UTC)
//   &players=N         (sample players, default 14)

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FakeStore } from '../../tests/fake-store.ts';
import { finishWalk, getResults, getState, loadPuzzle, markStart, type GameCtx } from '../../src/server/core/game.ts';
import { registerPost } from '../../src/server/core/posts.ts';
import { setDogName } from '../../src/server/core/dognames.ts';
import { utcDate } from '../../src/shared/dates.ts';
import { isWalkable, type Puzzle } from '../../src/shared/puzzle.ts';
import { createRng, hashString } from '../../src/shared/rng.ts';
import { shortestRoute, stepsHome } from '../../src/shared/walk.ts';

const params = new URLSearchParams(location.search);
const scene = params.get('scene') ?? 'play';
const date = params.get('date') ?? utcDate(new Date());
const now = new Date(`${date}T${params.get('time') ?? '15:20'}:00Z`);
const store = new FakeStore();
const ctx: GameCtx = { store, now };
const guest = scene === 'guest' || scene === 'splash-guest';
const me = guest ? { userId: null, username: null } : { userId: 't2_preview', username: 'preview_walker' };

Object.assign(globalThis, {
  devvit: {
    context: {
      postId: 't3_preview',
      userId: me.userId ?? undefined,
      username: me.username ?? undefined,
      subredditName: 'Sniffari',
      postData: { date },
    },
    webViewMode: 1,
    entrypoints: { default: 'splash.html', game: 'game.html' },
  },
});

const SAMPLE_NAMES = [
  'sample_biscuit',
  'sample_pickle',
  'sample_noodle',
  'sample_waffles',
  'sample_mochi',
  'sample_pretzel',
  'sample_bean',
  'sample_toast',
  'sample_pepper',
  'sample_nacho',
  'sample_crumpet',
  'sample_dumpling',
  'sample_turnip',
  'sample_custard',
];

/** A plausible walk: wander to a few random squares, then head home. */
function sampleWalk(p: Puzzle, seed: number): number[] {
  const rng = createRng(hashString(`sample:${p.date}:${seed}`));
  const home = stepsHome(p);
  const path = [p.home];
  let used = 0;
  const open = [...p.cells].map((_, i) => i).filter((i) => isWalkable(p, i) && i !== p.home);
  for (let k = 0; k < 6; k++) {
    const target = rng.pick(open);
    const end = path[path.length - 1] as number;
    const route = shortestRoute(p, end, target, p.leash - used - (home[target] ?? 99));
    if (!route) continue;
    for (const c of route) {
      path.push(c);
      used += p.cells[c] === '~' ? 2 : 1;
    }
  }
  const back = shortestRoute(p, path[path.length - 1] as number, p.home, p.leash - used) ?? [];
  return [...path, ...back];
}

async function seed(): Promise<Puzzle> {
  const p = await loadPuzzle(store, date);
  await registerPost(store, 't3_preview', date);
  await setDogName(store, date, { name: 'Mochi', by: 'sample_pickle', source: 'comment', commentId: 't1_sample' });
  const count = Number(params.get('players') ?? 14);
  for (let i = 0; i < count; i++) {
    const who = { userId: `t2_s${i}`, username: SAMPLE_NAMES[i % SAMPLE_NAMES.length] as string };
    const walkCtx = { store, now: new Date(now.getTime() - (count - i) * 600_000) };
    await markStart({ store, now: new Date(walkCtx.now.getTime() - (70 + i * 23) * 1000) }, date, who);
    const path = i % 4 === 0 ? p.perfectRoute : sampleWalk(p, i);
    await finishWalk(walkCtx, date, who, { path });
  }
  return p;
}

function prepareStorage(p: Puzzle): void {
  localStorage.clear();
  if (scene !== 'tutorial') localStorage.setItem('sniffari:tips-done', '1');
  if (scene === 'play' || scene === 'help' || scene === 'splash' || scene === 'guest') {
    const partial = p.perfectRoute.slice(0, Math.max(2, Math.floor(p.perfectRoute.length * 0.55)));
    localStorage.setItem(`sniffari:draft:${date}`, JSON.stringify(partial));
  }
  if (scene === 'confirm') {
    localStorage.setItem(`sniffari:draft:${date}`, JSON.stringify(sampleWalk(p, 99)));
  }
}

function installFetch(): void {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : input.url;
    const path = url.replace(location.origin, '');
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
    await new Promise((r) => setTimeout(r, 40));
    try {
      if (path.startsWith('/api/state')) return json(await getState(ctx, date, me));
      if (path.startsWith('/api/start')) return json({ ok: true, message: 'ok' });
      if (path.startsWith('/api/finish')) return json(await finishWalk(ctx, date, me, body));
      if (path.startsWith('/api/results')) return json(await getResults(ctx, date, me, { reveal: path.includes('reveal=1') }));
      if (path.startsWith('/api/share')) return json({ ok: true, message: 'Posted in the results thread (preview).', text: '' });
      if (path.startsWith('/api/subscribe')) return json({ ok: true, message: 'Joined (preview).' });
      if (path.startsWith('/api/telemetry')) return json({ journeyId: 'preview' });
    } catch (err) {
      return json({ type: 'error', message: err instanceof Error ? err.message : 'error' }, 400);
    }
    return new Response('not found', { status: 404 });
  };
}

const clickText = (label: string, delay: number): void => {
  setTimeout(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim().startsWith(label));
    b?.click();
  }, delay);
};

async function main(): Promise<void> {
  const p = await seed();
  if (scene === 'result' || scene === 'top' || scene === 'perfect' || scene === 'splash-done') {
    await finishWalk({ store, now }, date, me, { path: sampleWalk(p, 7) });
  }
  prepareStorage(p);
  installFetch();
  await import('../../src/client/styles.css');
  const root = document.getElementById('root');
  if (!root) return;
  if (scene.startsWith('splash')) {
    const { SplashApp } = await import('../../src/client/SplashApp.tsx');
    createRoot(root).render(
      <StrictMode>
        <SplashApp />
      </StrictMode>,
    );
    return;
  }
  const { GameApp } = await import('../../src/client/GameApp.tsx');
  createRoot(root).render(
    <StrictMode>
      <GameApp />
    </StrictMode>,
  );
  if (scene === 'help') clickText('?', 700);
  if (scene === 'confirm') clickText('Finish walk', 700);
  if (scene === 'top') clickText('Top dogs', 1200);
  if (scene === 'perfect') clickText('Perfect walk', 1200);
}

void main();
