// Daily streaks. A day counts when you finish that day's walk on that UTC day.

import { addDays } from './dates.ts';

export type Streak = { current: number; best: number; last: string | null };

export const EMPTY_STREAK: Streak = { current: 0, best: 0, last: null };

/** The streak after finishing the walk for `date` on that same day. */
export function advanceStreak(s: Streak, date: string): Streak {
  if (s.last === date) return s;
  const current = s.last === addDays(date, -1) ? s.current + 1 : 1;
  return { current, best: Math.max(s.best, current), last: date };
}

/** The streak as it stands on `today` (it lapses after a missed day). */
export function liveStreak(s: Streak, today: string): number {
  if (!s.last) return 0;
  if (s.last === today || s.last === addDays(today, -1)) return s.current;
  return 0;
}
