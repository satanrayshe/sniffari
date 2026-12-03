// Scheduler, triggers and moderator menu actions.

import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import type { OnAppInstallRequest, TriggerResponse, UiResponse } from '@devvit/web/shared';
import { utcDate } from '../../shared/dates.ts';
import { readAutoPost, redditPort, store } from '../adapters.ts';
import { postDay } from '../core/posts.ts';

export const scheduled = new Hono();
export const triggers = new Hono();
export const menu = new Hono();

// 00:00 UTC: post today's walk.
scheduled.post('/daily', async (c) => {
  await c.req.json<TaskRequest>().catch(() => null);
  try {
    if (await readAutoPost()) {
      const out = await postDay(store, redditPort, utcDate(new Date()), { force: false });
      console.log('daily post', JSON.stringify(out));
    }
  } catch (err) {
    console.error('daily post failed', err);
  }
  return c.json<TaskResponse>({}, 200);
});

// Installing the app posts today's walk straight away.
triggers.post('/on-app-install', async (c) => {
  const input = await c.req.json<OnAppInstallRequest>().catch(() => null);
  try {
    const { postId, created } = await postDay(store, redditPort, utcDate(new Date()), { force: false });
    return c.json<TriggerResponse>({
      status: 'success',
      message: created ? `Posted today's walk (${postId}) on ${input?.type ?? 'install'}` : 'Walk already posted',
    });
  } catch (err) {
    console.error('install post failed', err);
    return c.json<TriggerResponse>({ status: 'error', message: "Failed to post today's walk" }, 400);
  }
});

const postUrl = (postId: string): string =>
  `https://reddit.com/r/${context.subredditName ?? ''}/comments/${postId.replace('t3_', '')}`;

// Moderator: open today's walk, posting it if the scheduler has not yet.
menu.post('/today', async (c) => {
  try {
    const { postId } = await postDay(store, redditPort, utcDate(new Date()), { force: false });
    if (!postId) return c.json<UiResponse>({ showToast: 'Posting is already in progress. Try again in a minute.' });
    return c.json<UiResponse>({ navigateTo: postUrl(postId) });
  } catch (err) {
    console.error('menu today failed', err);
    return c.json<UiResponse>({ showToast: 'Could not create the post.' });
  }
});

// Moderator: another post for today's walk (same map, same leaderboard).
menu.post('/repost', async (c) => {
  try {
    const { postId } = await postDay(store, redditPort, utcDate(new Date()), { force: true });
    if (!postId) return c.json<UiResponse>({ showToast: 'Could not create the post.' });
    return c.json<UiResponse>({ navigateTo: postUrl(postId) });
  } catch (err) {
    console.error('menu repost failed', err);
    return c.json<UiResponse>({ showToast: 'Could not create the post.' });
  }
});
