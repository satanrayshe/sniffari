// Wires the game core to the real Devvit capabilities.

import { context, reddit, redis, settings } from '@devvit/web/server';
import { isT1, isT3 } from '@devvit/web/shared';
import type { CommentsPort } from './core/dognames.ts';
import type { GameCtx, Player } from './core/game.ts';
import type { CommentLike } from '../shared/names.ts';
import type { RedditPort } from './core/posts.ts';
import type { Store } from './core/store.ts';

export const store: Store = redis;

export function gameCtx(): GameCtx {
  return { store, now: new Date() };
}

export async function readAutoPost(): Promise<boolean> {
  try {
    const auto = await settings.get<boolean>('autoPost');
    return auto !== false;
  } catch (err) {
    console.warn('settings unavailable, using defaults', err);
    return true;
  }
}

export async function currentPlayer(): Promise<Player> {
  const userId = context.userId ?? null;
  if (!userId) return { userId: null, username: null };
  let username = context.username ?? null;
  if (!username) {
    try {
      username = (await reddit.getCurrentUsername()) ?? null;
    } catch {
      username = null;
    }
  }
  return { userId, username };
}

export const redditPort: RedditPort = {
  async createPost({ title, date, number, fallback }): Promise<string> {
    const subredditName = context.subredditName;
    if (!subredditName) throw new Error('No subreddit in context');
    const post = await reddit.submitCustomPost({
      subredditName,
      title,
      entry: 'default',
      postData: { date, number },
      textFallback: { text: fallback },
    });
    return post.id;
  },
  async pinResultsComment(postId: string, text: string): Promise<string> {
    if (!isT3(postId)) throw new Error(`Not a post id: ${postId}`);
    const comment = await reddit.submitComment({ id: postId, text, runAs: 'APP' });
    try {
      await comment.distinguish(true);
    } catch (err) {
      console.warn('could not pin the results comment', err);
    }
    return comment.id;
  },
};

export async function replyAsUser(parentId: string, text: string): Promise<void> {
  if (!isT1(parentId)) throw new Error(`Not a comment id: ${parentId}`);
  await reddit.submitComment({ id: parentId, text, runAs: 'USER' });
}

export const commentsPort: CommentsPort = {
  async topLevelComments(postId: string): Promise<CommentLike[]> {
    if (!isT3(postId)) return [];
    const comments = await reddit.getComments({ postId, sort: 'top', depth: 1, limit: 200, pageSize: 100 }).all();
    return comments
      .filter((c) => c.parentId === postId)
      .map((c) => ({
        id: c.id,
        body: c.body ?? '',
        score: c.score,
        authorName: c.authorName ?? '[deleted]',
        createdAt: c.createdAt.getTime(),
        hidden: c.removed || c.spam,
      }));
  },
  async appUsername(): Promise<string | null> {
    try {
      const app = await reddit.getAppUser();
      return app?.username ?? null;
    } catch {
      return context.appSlug ?? null;
    }
  },
};
