// Scheduler, triggers and moderator menu actions.

import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import type {
  OnAppInstallRequest,
  OnCommentDeleteRequest,
  OnModActionRequest,
  TriggerResponse,
  UiResponse,
} from '@devvit/web/shared';
import { utcDate } from '../../shared/dates.ts';
import { commentsPort, readAutoPost, redditPort, store } from '../adapters.ts';
import { forgetComment, nameDay } from '../core/dognames.ts';
import { postDay } from '../core/posts.ts';

export const scheduled = new Hono();
export const triggers = new Hono();
export const menu = new Hono();

// 00:00 UTC: name today's dog from yesterday's comments, then post today's walk.
scheduled.post('/daily', async (c) => {
  await c.req.json<TaskRequest>().catch(() => null);
  const today = utcDate(new Date());
  try {
    const named = await nameDay(store, commentsPort, today);
    console.log('dog name', JSON.stringify(named));
  } catch (err) {
    console.error('naming failed', err);
  }
  try {
    if (await readAutoPost()) {
      const out = await postDay(store, redditPort, today, { force: false });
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

// Respect deletions: a dog name taken from a comment goes when the comment does.
triggers.post('/on-comment-delete', async (c) => {
  const input = await c.req.json<OnCommentDeleteRequest>().catch(() => null);
  if (input?.commentId) await forgetComment(store, input.commentId);
  return c.json<TriggerResponse>({ status: 'success', message: 'ok' });
});

triggers.post('/on-mod-action', async (c) => {
  const input = await c.req.json<OnModActionRequest>().catch(() => null);
  const action = input?.action ?? '';
  const commentId = input?.targetComment?.id;
  if ((action === 'removecomment' || action === 'spamcomment') && commentId) await forgetComment(store, commentId);
  return c.json<TriggerResponse>({ status: 'success', message: 'ok' });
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
