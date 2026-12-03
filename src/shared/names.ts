// Each day's dog gets its name from the community: the top-voted top-level
// comment on yesterday's post that is just a name. Days without one use a
// name from a fixed list, picked by date.

import { hashString } from './rng.ts';

export const MAX_NAME_LENGTH = 16;

export type CommentLike = {
  id: string;
  body: string;
  score: number;
  authorName: string;
  createdAt: number;
  /** True when removed by mods, deleted, or marked as spam. */
  hidden: boolean;
};

export type DogName = {
  name: string;
  /** Reddit username without the u/ prefix, when the community named the dog. */
  by: string | null;
  source: 'comment' | 'default';
  commentId?: string;
};

const DEFAULT_NAMES = [
  'Biscuit',
  'Pickle',
  'Noodle',
  'Waffles',
  'Mochi',
  'Pretzel',
  'Bean',
  'Toast',
  'Pepper',
  'Nacho',
  'Crumpet',
  'Dumpling',
  'Turnip',
  'Custard',
  'Maple',
  'Olive',
  'Sprout',
  'Clementine',
  'Bagel',
  'Pudding',
  'Juniper',
  'Muffin',
  'Gravy',
  'Sesame',
] as const;

export function defaultName(date: string): DogName {
  const name = DEFAULT_NAMES[hashString(`dog:${date}`) % DEFAULT_NAMES.length] ?? 'Biscuit';
  return { name, by: null, source: 'default' };
}

/**
 * Turns a comment into a dog name, or null if it does not look like one.
 * Only short, plain names count: one to three words of letters, no links,
 * no mentions, no markdown, no result lines.
 */
export function sanitizeDogName(raw: string): string | null {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length !== 1) return null;
  let s = (lines[0] ?? '').trim();
  if (/^sniffari\s*#/i.test(s)) return null;
  if (/https?:\/\/|www\.|\]\(|(^|\s|\/)(u|r)\/\w/i.test(s)) return null;
  s = s
    .replace(/^>+\s*/, '')
    .replace(/[*_~`#|^]/g, '')
    .replace(/^["'“”‘’]+|["'“”‘’.!]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length < 2 || s.length > MAX_NAME_LENGTH) return null;
  if (!/^[\p{L}][\p{L}'’ -]*$/u.test(s)) return null;
  if (s.split(' ').length > 3) return null;
  // Title case each word, keeping the rest as typed ("mcFluff" stays "McFluff").
  return s
    .split(' ')
    .map((w) => (w ? (w[0] ?? '').toLocaleUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** The best-voted usable name. Earlier comments win ties. */
export function pickName(comments: readonly CommentLike[], excludeAuthors: readonly string[] = []): DogName | null {
  const skip = new Set(excludeAuthors.map((a) => a.toLowerCase()));
  const usable = comments
    .filter((c) => !c.hidden && !skip.has(c.authorName.toLowerCase()))
    .filter((c) => c.authorName !== '[deleted]' && c.body !== '[deleted]' && c.body !== '[removed]')
    .map((c) => ({ c, name: sanitizeDogName(c.body) }))
    .filter((x): x is { c: CommentLike; name: string } => x.name !== null)
    .sort((a, b) => b.c.score - a.c.score || a.c.createdAt - b.c.createdAt);
  const top = usable[0];
  if (!top) return null;
  return { name: top.name, by: top.c.authorName, source: 'comment', commentId: top.c.id };
}
