// Daily posts. Reddit access comes in through a small port so the logic can
// be tested without Reddit.

import { formatLong, walkNumber } from '../../shared/dates.ts';
import type { DogName } from '../../shared/names.ts';
import type { Puzzle } from '../../shared/puzzle.ts';
import { getDogName } from './dognames.ts';
import { loadPuzzle } from './game.ts';
import { K, type Store } from './store.ts';

export type RedditPort = {
  /** Creates the interactive post and returns its id (t3_...). */
  createPost(input: { title: string; date: string; number: number; fallback: string }): Promise<string>;
  /** Adds the app's pinned results comment to a post and returns its id (t1_...). */
  pinResultsComment(postId: string, text: string): Promise<string>;
};

export function postTitle(p: Puzzle): string {
  return `Sniffari #${p.number}: ${p.title}`;
}

export function fallbackText(p: Puzzle, dog: DogName): string {
  return [
    `**Sniffari #${p.number}**, ${formatLong(p.date)}: ${p.title.toLowerCase()}.`,
    '',
    `Today's dog is ${dog.name}${dog.by ? ` (named by u/${dog.by})` : ''}.`,
    '',
    `Today's neighbourhood is ${p.size}x${p.size} with ${p.objects.length} things to sniff and a ${p.leash}-step leash. ` +
      `Walk beside things to sniff them, get home before the leash runs out. The perfect walk scores ${p.par}.`,
    '',
    "Name tomorrow's dog: leave a top-level comment that is just a name. The top-voted name at 00:00 UTC walks tomorrow.",
    '',
    'Open this post in the Reddit app or on reddit.com to play.',
  ].join('\n');
}

export const RESULTS_COMMENT = [
  "**Results thread.** Finished today's walk? Tap **Comment my result** in the game to reply here with your score.",
  'It posts from your account, only when you tap, and never shows your route.',
  '',
  "Name tomorrow's dog with a top-level comment that is just a name: the top-voted one walks tomorrow. Tactics talk welcome too.",
].join('\n');

export type PostOutcome = { postId: string | null; created: boolean };

/**
 * Posts the walk for `date`. Without `force` it posts at most once per day,
 * even if the scheduler fires twice or the app is installed twice.
 */
export async function postDay(store: Store, port: RedditPort, date: string, opts: { force: boolean }): Promise<PostOutcome> {
  const existing = await store.get(K.dayPost(date));
  if (!opts.force) {
    if (existing) return { postId: existing, created: false };
    const locked = await store.hSetNX(K.postLocks, date, String(Date.now()));
    if (locked !== 1) return { postId: null, created: false };
  }
  const puzzle = await loadPuzzle(store, date);
  let postId: string;
  try {
    postId = await port.createPost({
      title: postTitle(puzzle),
      date,
      number: walkNumber(date),
      fallback: fallbackText(puzzle, await getDogName(store, date)),
    });
  } catch (err) {
    // Let the next run (or a moderator) try again.
    if (!opts.force) await store.hDel(K.postLocks, [date]);
    throw err;
  }
  await registerPost(store, postId, date);
  try {
    const commentId = await port.pinResultsComment(postId, RESULTS_COMMENT);
    await store.hSet(K.roots, { [postId]: commentId });
  } catch (err) {
    // The share button creates the thread later if this fails.
    console.warn('results comment failed', err);
  }
  return { postId, created: true };
}

export async function registerPost(store: Store, postId: string, date: string): Promise<void> {
  const existing = await store.get(K.dayPost(date));
  if (!existing) await store.set(K.dayPost(date), postId);
  await store.hSet(K.postDates, { [postId]: date });
  await store.zAdd(K.days, { member: date, score: walkNumber(date) });
}

/** The pinned results comment for a post, creating it if it is missing. */
export async function resultsRoot(store: Store, port: RedditPort, postId: string): Promise<string> {
  const known = await store.hGet(K.roots, postId);
  if (known) return known;
  const id = await port.pinResultsComment(postId, RESULTS_COMMENT);
  await store.hSet(K.roots, { [postId]: id });
  return id;
}
