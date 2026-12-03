import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import { isT3 } from '@devvit/web/shared';
import type { ErrorResponse, FlairResponse, ShareResponse, SimpleResponse } from '../../shared/api.ts';
import { weekdayName } from '../../shared/dates.ts';
import { shareText } from '../../shared/share.ts';
import { currentPlayer, gameCtx, redditPort, replyAsUser, store } from '../adapters.ts';
import {
  GameError,
  finishWalk,
  flairText,
  getArchive,
  setFlairPreference,
  getResults,
  getState,
  loadPuzzle,
  markStart,
  readWalk,
  resolvePostDate,
  streakFor,
} from '../core/game.ts';
import { resultsRoot } from '../core/posts.ts';
import { K } from '../core/store.ts';

export const api = new Hono();

const fail = (message: string): ErrorResponse => ({ type: 'error', message });

async function postDate(now: Date): Promise<string> {
  return resolvePostDate(store, context.postId, context.postData, now);
}

function statusOf(err: unknown): 400 | 401 | 500 {
  if (err instanceof GameError) return err.status === 401 ? 401 : 400;
  return 500;
}

api.get('/state', async (c) => {
  try {
    const ctx = gameCtx();
    return c.json(await getState(ctx, await postDate(ctx.now), await currentPlayer()));
  } catch (err) {
    console.error('state failed', err);
    return c.json(fail("Could not load today's walk. Try again in a moment."), 500);
  }
});

api.post('/start', async (c) => {
  try {
    const ctx = gameCtx();
    await markStart(ctx, await postDate(ctx.now), await currentPlayer());
    return c.json<SimpleResponse>({ ok: true, message: 'ok' });
  } catch (err) {
    console.warn('start failed', err);
    return c.json<SimpleResponse>({ ok: false, message: 'not recorded' });
  }
});

async function applyFlair(username: string, streak: number, on: boolean): Promise<void> {
  const subredditName = context.subredditName;
  if (!subredditName) return;
  if (on) {
    await reddit.setUserFlair({
      subredditName,
      username,
      text: flairText(streak),
      backgroundColor: '#d9522b',
      textColor: 'light',
    });
  } else {
    await reddit.removeUserFlair(subredditName, username);
  }
}

api.post('/finish', async (c) => {
  try {
    const ctx = gameCtx();
    const body: unknown = await c.req.json().catch(() => null);
    const player = await currentPlayer();
    const res = await finishWalk(ctx, await postDate(ctx.now), player, body);
    // Keep an opted-in streak flair up to date.
    if (res.recorded && res.me.flair && player.username) {
      await applyFlair(player.username, res.me.streak, true).catch((err: unknown) => console.warn('flair update failed', err));
    }
    return c.json(res);
  } catch (err) {
    if (!(err instanceof GameError)) console.error('finish failed', err);
    const message = err instanceof GameError ? err.message : 'Could not save your walk. Try again in a moment.';
    return c.json(fail(message), statusOf(err));
  }
});

api.get('/results', async (c) => {
  try {
    const ctx = gameCtx();
    const reveal = c.req.query('reveal') === '1';
    return c.json(await getResults(ctx, await postDate(ctx.now), await currentPlayer(), { reveal }));
  } catch (err) {
    console.error('results failed', err);
    return c.json(fail('Could not load the results.'), 500);
  }
});

api.get('/archive', async (c) => {
  try {
    return c.json({ type: 'archive', walks: await getArchive(gameCtx(), await currentPlayer()) });
  } catch (err) {
    console.error('archive failed', err);
    return c.json(fail('Could not load earlier walks.'), 500);
  }
});

// Replies to the pinned results comment from the player's own account.
// Only on an explicit tap; the client shows the exact text first.
api.post('/share', async (c) => {
  const player = await currentPlayer();
  const postId = context.postId;
  if (!player.userId || !postId || !isT3(postId)) {
    return c.json<ShareResponse>({ ok: false, message: 'Log in to comment your result.', text: '' });
  }
  const ctx = gameCtx();
  const date = await postDate(ctx.now);
  const walk = await readWalk(store, date, player.userId);
  if (!walk) return c.json<ShareResponse>({ ok: false, message: 'Finish the walk first.', text: '' });
  const puzzle = await loadPuzzle(store, date);
  const streak = date === ctx.now.toISOString().slice(0, 10) ? await streakFor(ctx, player.userId) : 0;
  const text = shareText({
    number: puzzle.number,
    weekday: weekdayName(date),
    score: walk.score,
    par: puzzle.par,
    steps: walk.steps,
    leash: puzzle.leash,
    streak,
  });
  const first = await store.hSetNX(K.shared(date), player.userId, '1');
  if (first !== 1) {
    return c.json<ShareResponse>({ ok: false, message: 'You already commented your result on this walk.', text });
  }
  await store.expire(K.shared(date), 30 * 24 * 3600);
  try {
    const root = await resultsRoot(store, redditPort, postId);
    await replyAsUser(root, text);
    return c.json<ShareResponse>({ ok: true, message: 'Posted in the results thread.', text });
  } catch (err) {
    console.error('share comment failed', err);
    await store.hDel(K.shared(date), [player.userId]);
    return c.json<ShareResponse>({ ok: false, message: 'Reddit did not take the comment. You can copy the text instead.', text });
  }
});

// Joins the community, only on an explicit tap.
api.post('/subscribe', async (c) => {
  const player = await currentPlayer();
  if (!player.userId) return c.json<SimpleResponse>({ ok: false, message: 'Log in to join.' });
  try {
    await reddit.subscribeToCurrentSubreddit();
    await store.hSet(K.user(player.userId), { joined: '1' });
    return c.json<SimpleResponse>({ ok: true, message: `Joined r/${context.subredditName ?? 'this community'}.` });
  } catch (err) {
    console.error('subscribe failed', err);
    return c.json<SimpleResponse>({ ok: false, message: 'Could not join right now.' });
  }
});

// Shows or removes the player's streak as user flair. Only on an explicit tap.
api.post('/flair', async (c) => {
  const player = await currentPlayer();
  if (!player.userId || !player.username) {
    return c.json<FlairResponse>({ ok: false, message: 'Log in to show a streak flair.', flair: false });
  }
  const body: unknown = await c.req.json().catch(() => null);
  const on = typeof body === 'object' && body !== null && Reflect.get(body, 'on') === true;
  const ctx = gameCtx();
  const streak = await streakFor(ctx, player.userId);
  try {
    await applyFlair(player.username, streak, on);
    await setFlairPreference(store, player.userId, on);
    return c.json<FlairResponse>({ ok: true, message: on ? `Flair set: ${flairText(streak)}` : 'Flair removed.', flair: on });
  } catch (err) {
    console.error('flair failed', err);
    return c.json<FlairResponse>({ ok: false, message: 'This community does not let the app set flair.', flair: !on });
  }
});
