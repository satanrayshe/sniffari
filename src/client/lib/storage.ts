// localStorage that never throws (it can be blocked inside some web views).
// Holds the walk in progress, a finished walk made while logged out (saved
// to the server after login), and which tips you have seen.

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function readPath(raw: string | null): number[] | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v) || !v.every((x) => Number.isInteger(x) && x >= 0)) return null;
    return v as number[];
  } catch {
    return null;
  }
}

const draftKey = (date: string): string => `sniffari:draft:${date}`;
const pendingKey = (date: string): string => `sniffari:pending:${date}`;
const TIPS = 'sniffari:tips-done';

export const storage = {
  loadDraft: (date: string): number[] | null => readPath(read(draftKey(date))),
  saveDraft: (date: string, path: readonly number[]): void => write(draftKey(date), JSON.stringify(path)),
  clearDraft: (date: string): void => write(draftKey(date), null),
  loadPending: (date: string): number[] | null => readPath(read(pendingKey(date))),
  savePending: (date: string, path: readonly number[]): void => write(pendingKey(date), JSON.stringify(path)),
  clearPending: (date: string): void => write(pendingKey(date), null),
  tipsDone: (): boolean => read(TIPS) === '1',
  markTipsDone: (): void => write(TIPS, '1'),
};
