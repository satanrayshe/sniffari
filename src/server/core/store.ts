// The subset of Devvit Redis the game uses. The real `redis` client from
// @devvit/web/server satisfies this type; tests use an in-memory fake.

export type Store = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<string>;
  expire(key: string, seconds: number): Promise<void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hSet(key: string, fieldValues: { [field: string]: string }): Promise<number>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  hDel(key: string, fields: string[]): Promise<number>;
  zAdd(key: string, ...members: { member: string; score: number }[]): Promise<number>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: { by: 'score' | 'lex' | 'rank'; reverse?: boolean },
  ): Promise<{ member: string; score: number }[]>;
};

/** Player data and daily results are dropped 30 days after the last write. */
export const KEEP_SECONDS = 30 * 24 * 3600;

/** Redis key names in one place. Data is already scoped per subreddit install. */
export const K = {
  puzzle: (date: string) => `puzzle:v1:${date}`,
  /** hash userId -> WalkRecord JSON */
  walks: (date: string) => `walks:${date}`,
  /** hash userId -> ms of the first step */
  started: (date: string) => `started:${date}`,
  /** zset username -> rank score */
  board: (date: string) => `board:${date}`,
  /** hash walkers, perfect, points, firstPerfect */
  stats: (date: string) => `stats:${date}`,
  /** hash score -> count */
  hist: (date: string) => `hist:${date}`,
  /** hash cell -> walkers who stepped there */
  heat: (date: string) => `heat:${date}`,
  /** hash object index -> walkers who sniffed it */
  sniffs: (date: string) => `sniffs:${date}`,
  /** hash userId -> comment id of their shared result */
  shared: (date: string) => `shared:${date}`,
  /** hash streak, best, last, walks, perfects */
  user: (userId: string) => `user:${userId}`,
  /** first post for a date */
  dayPost: (date: string) => `daypost:${date}`,
  /** hash postId -> date */
  postDates: 'postdates',
  /** hash postId -> pinned results comment id */
  roots: 'roots',
  /** hash date -> timestamp, guards the scheduler against double posting */
  postLocks: 'postlocks',
  /** zset date -> walk number, every date that has a post */
  days: 'days',
  /** hash date -> DogName JSON (community-picked names only) */
  names: 'names',
  /** hash commentId -> date, so a deleted comment can take its name with it */
  nameComments: 'names:comments',
} as const;
