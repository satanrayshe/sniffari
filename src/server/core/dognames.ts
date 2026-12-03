// The community names each day's dog: at 00:00 UTC the top-voted top-level
// comment on yesterday's post that is just a name becomes today's dog.

import { addDays } from '../../shared/dates.ts';
import { defaultName, pickName, type CommentLike, type DogName } from '../../shared/names.ts';
import { K, type Store } from './store.ts';

export type CommentsPort = {
  /** Top-level comments on a post. */
  topLevelComments(postId: string): Promise<CommentLike[]>;
  /** The app account's username, so its own comments are never picked. */
  appUsername(): Promise<string | null>;
};

function parseName(raw: string | undefined): DogName | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const name = Reflect.get(v, 'name');
    const by = Reflect.get(v, 'by');
    const commentId = Reflect.get(v, 'commentId');
    if (typeof name !== 'string' || !name) return null;
    return {
      name,
      by: typeof by === 'string' ? by : null,
      source: 'comment',
      ...(typeof commentId === 'string' ? { commentId } : {}),
    };
  } catch {
    return null;
  }
}

/** Today's dog: the community's pick if there is one, else a name from the list. */
export async function getDogName(store: Store, date: string): Promise<DogName> {
  return parseName(await store.hGet(K.names, date)) ?? defaultName(date);
}

export async function setDogName(store: Store, date: string, name: DogName): Promise<void> {
  const old = parseName(await store.hGet(K.names, date));
  if (old?.commentId) await store.hDel(K.nameComments, [old.commentId]);
  await store.hSet(K.names, { [date]: JSON.stringify(name) });
  if (name.commentId) await store.hSet(K.nameComments, { [name.commentId]: date });
}

/** A deleted or removed comment takes its name with it (the day falls back to the list). */
export async function forgetComment(store: Store, commentId: string): Promise<string | null> {
  const date = await store.hGet(K.nameComments, commentId);
  if (!date) return null;
  const current = parseName(await store.hGet(K.names, date));
  if (current?.commentId === commentId) await store.hDel(K.names, [date]);
  await store.hDel(K.nameComments, [commentId]);
  return date;
}

/** Names `date`'s dog from the comments on the previous day's post. */
export async function nameDay(store: Store, port: CommentsPort, date: string): Promise<DogName | null> {
  const existing = parseName(await store.hGet(K.names, date));
  if (existing) return existing;
  const postId = await store.get(K.dayPost(addDays(date, -1)));
  if (!postId) return null;
  const comments = await port.topLevelComments(postId);
  const app = await port.appUsername();
  const name = pickName(comments, app ? [app] : []);
  if (name) await setDogName(store, date, name);
  return name;
}
