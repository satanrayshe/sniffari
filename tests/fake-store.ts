// In-memory stand-in for the Devvit Redis subset in src/server/core/store.ts.

import type { Store } from '../src/server/core/store.ts';

export class FakeStore implements Store {
  strings = new Map<string, string>();
  hashes = new Map<string, Map<string, string>>();
  zsets = new Map<string, Map<string, number>>();
  expiries = new Map<string, number>();

  private hash(key: string): Map<string, string> {
    let h = this.hashes.get(key);
    if (!h) {
      h = new Map();
      this.hashes.set(key, h);
    }
    return h;
  }

  private sorted(key: string): { member: string; score: number }[] {
    return [...(this.zsets.get(key) ?? [])]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => a.score - b.score || a.member.localeCompare(b.member));
  }

  async get(key: string): Promise<string | undefined> {
    return this.strings.get(key);
  }
  async set(key: string, value: string): Promise<string> {
    this.strings.set(key, value);
    return 'OK';
  }
  async expire(key: string, seconds: number): Promise<void> {
    this.expiries.set(key, seconds);
  }
  async hGet(key: string, field: string): Promise<string | undefined> {
    return this.hashes.get(key)?.get(field);
  }
  async hSet(key: string, fieldValues: { [field: string]: string }): Promise<number> {
    const h = this.hash(key);
    let added = 0;
    for (const [f, v] of Object.entries(fieldValues)) {
      if (!h.has(f)) added++;
      h.set(f, v);
    }
    return added;
  }
  async hSetNX(key: string, field: string, value: string): Promise<number> {
    const h = this.hash(key);
    if (h.has(field)) return 0;
    h.set(field, value);
    return 1;
  }
  async hGetAll(key: string): Promise<Record<string, string>> {
    return Object.fromEntries(this.hashes.get(key) ?? []);
  }
  async hIncrBy(key: string, field: string, value: number): Promise<number> {
    const h = this.hash(key);
    const next = Number(h.get(field) ?? '0') + value;
    h.set(field, String(next));
    return next;
  }
  async hDel(key: string, fields: string[]): Promise<number> {
    const h = this.hashes.get(key);
    if (!h) return 0;
    let n = 0;
    for (const f of fields) if (h.delete(f)) n++;
    return n;
  }
  async zAdd(key: string, ...members: { member: string; score: number }[]): Promise<number> {
    let z = this.zsets.get(key);
    if (!z) {
      z = new Map();
      this.zsets.set(key, z);
    }
    let added = 0;
    for (const m of members) {
      if (!z.has(m.member)) added++;
      z.set(m.member, m.score);
    }
    return added;
  }
  async zRank(key: string, member: string): Promise<number | undefined> {
    const i = this.sorted(key).findIndex((x) => x.member === member);
    return i < 0 ? undefined : i;
  }
  async zCard(key: string): Promise<number> {
    return this.zsets.get(key)?.size ?? 0;
  }
  async zRange(
    key: string,
    start: number | string,
    stop: number | string,
    options?: { by: 'score' | 'lex' | 'rank'; reverse?: boolean },
  ): Promise<{ member: string; score: number }[]> {
    const all = this.sorted(key);
    if (options?.reverse) all.reverse();
    const s = Number(start);
    const e = Number(stop);
    return all.slice(s, e < 0 ? all.length + e + 1 : e + 1);
  }
}
