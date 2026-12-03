// Request and response shapes between the web view and the server.

import type { DogName } from './names.ts';
import type { PublicPuzzle } from './puzzle.ts';

export type ErrorResponse = { type: 'error'; message: string };

export type Me = {
  loggedIn: boolean;
  username: string | null;
  streak: number;
  best: number;
  walks: number;
  perfects: number;
  /** Opted in to a streak flair in this community. */
  flair: boolean;
};

export type MyWalk = {
  path: number[];
  score: number;
  steps: number;
  secs: number | null;
  perfect: boolean;
  rank: number | null;
};

export type DayStats = {
  walkers: number;
  perfect: number;
  average: number;
  firstPerfect: string | null;
};

export type StateResponse = {
  type: 'state';
  puzzle: PublicPuzzle;
  today: string;
  /** True when this post's walk is today's walk (only today's walk counts for streaks). */
  isToday: boolean;
  now: number;
  nextWalkAt: number;
  me: Me;
  mine: MyWalk | null;
  stats: DayStats;
  /** Today's dog, named by the community (or from the list). */
  dog: DogName;
};

export type FinishRequest = { path: number[] };

export type FinishResponse = {
  type: 'finish';
  /** False when you had already finished this walk (your first walk stands). */
  recorded: boolean;
  mine: MyWalk;
  me: Me;
  stats: DayStats;
};

export type LeaderRow = {
  rank: number;
  username: string;
  score: number;
  steps: number;
  secs: number | null;
  me: boolean;
};

export type ResultsResponse = {
  type: 'results';
  walkers: number;
  leaderboard: LeaderRow[];
  myRank: number | null;
  /** score -> number of walkers */
  histogram: Record<string, number>;
  /** walkers who stepped on each square */
  heat: number[];
  /** walkers who sniffed each thing (same order as puzzle.objects) */
  sniffs: number[];
  /** One perfect walk, only after you finish. */
  perfectRoute: number[] | null;
  stats: DayStats;
};

export type ShareResponse = { ok: boolean; message: string; text: string };

export type SimpleResponse = { ok: boolean; message: string };

export type FlairResponse = { ok: boolean; message: string; flair: boolean };

export type ArchiveEntry = { date: string; number: number; title: string; postId: string; walked: boolean };

export type ArchiveResponse = { type: 'archive'; walks: ArchiveEntry[] };
