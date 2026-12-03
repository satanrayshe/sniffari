// Every Sniffari walk belongs to one UTC calendar day ("YYYY-MM-DD").
// A new map appears at 00:00 UTC (05:30 IST, 19:00 EST the evening before).

export const EPOCH = '2026-12-01';
const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** Milliseconds at UTC midnight for a valid date string, otherwise null. */
export function parseDate(value: string): number | null {
  const m = DATE_RE.exec(value);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return ms;
}

export function isDateString(value: unknown): value is string {
  return typeof value === 'string' && parseDate(value) !== null;
}

function mustParse(value: string): number {
  const ms = parseDate(value);
  if (ms === null) throw new Error(`Invalid date string: ${value}`);
  return ms;
}

/** The UTC date of an instant, as YYYY-MM-DD. */
export function utcDate(at: Date): string {
  return at.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return utcDate(new Date(mustParse(date) + days * DAY_MS));
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function dayDiff(from: string, to: string): number {
  return Math.round((mustParse(to) - mustParse(from)) / DAY_MS);
}

/** 0 = Sunday ... 6 = Saturday. */
export function weekdayIndex(date: string): number {
  return new Date(mustParse(date)).getUTCDay();
}

export function weekdayName(date: string): string {
  return WEEKDAYS[weekdayIndex(date)] ?? '';
}

/** Walk number shown to players. EPOCH is walk #1. */
export function walkNumber(date: string): number {
  return dayDiff(EPOCH, date) + 1;
}

/** "Thursday 3 December" */
export function formatLong(date: string): string {
  const d = new Date(mustParse(date));
  return `${weekdayName(date)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()] ?? ''}`;
}

/** "Thu 3 Dec" */
export function formatShort(date: string): string {
  const d = new Date(mustParse(date));
  const wd = weekdayName(date).slice(0, 3);
  const mo = (MONTHS[d.getUTCMonth()] ?? '').slice(0, 3);
  return `${wd} ${d.getUTCDate()} ${mo}`;
}

/** Milliseconds until the next 00:00 UTC after `now`. */
export function msUntilNextWalk(now: Date): number {
  const next = mustParse(utcDate(now)) + DAY_MS;
  return next - now.getTime();
}
