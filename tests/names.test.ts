import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forgetComment, getDogName, nameDay, setDogName, type CommentsPort } from '../src/server/core/dognames.ts';
import { getState } from '../src/server/core/game.ts';
import { K } from '../src/server/core/store.ts';
import { defaultName, pickName, sanitizeDogName, type CommentLike } from '../src/shared/names.ts';
import { FakeStore } from './fake-store.ts';

const c = (id: string, body: string, score: number, authorName = `user_${id}`, extra: Partial<CommentLike> = {}): CommentLike => ({
  id,
  body,
  score,
  authorName,
  createdAt: Number(id.replace(/\D/g, '')) || 0,
  hidden: false,
  ...extra,
});

test('only short plain names count', () => {
  assert.equal(sanitizeDogName('biscuit'), 'Biscuit');
  assert.equal(sanitizeDogName('  "Sir Waffles"  '), 'Sir Waffles');
  assert.equal(sanitizeDogName('**Mochi**!'), 'Mochi');
  assert.equal(sanitizeDogName("o'malley"), "O'malley");
  assert.equal(sanitizeDogName('Sniffari #7 (Monday): 13 of 13'), null, 'result lines are not names');
  assert.equal(sanitizeDogName('check https://example.com'), null);
  assert.equal(sanitizeDogName('u/someone'), null);
  assert.equal(sanitizeDogName('r/dogs'), null);
  assert.equal(sanitizeDogName('Rex\nsecond line'), null, 'one line only');
  assert.equal(sanitizeDogName('The Most Magnificent Pupper'), null, 'too long');
  assert.equal(sanitizeDogName('one two three four'), null, 'too many words');
  assert.equal(sanitizeDogName('R2D2'), null, 'letters only');
  assert.equal(sanitizeDogName('I took the long way past the cart and it was worth it'), null, 'tactics talk is not a name');
  assert.equal(sanitizeDogName('x'), null);
});

test('the top-voted usable name wins; the app and hidden comments never do', () => {
  const comments = [
    c('t1_1', 'I went left first and got 14', 50),
    c('t1_2', 'Pickle', 12),
    c('t1_3', 'Noodle', 30, 'sniffari'),
    c('t1_4', 'Gravy', 40, 'bob', { hidden: true }),
    c('t1_5', 'Toast', 12),
  ];
  const name = pickName(comments, ['Sniffari']);
  assert.deepEqual(name, { name: 'Pickle', by: 'user_t1_2', source: 'comment', commentId: 't1_2' }, 'earlier comment wins a tie');
  assert.equal(pickName([c('t1_9', 'no names here, just chat', 3)]), null);
});

test('default names are stable per date', () => {
  assert.deepEqual(defaultName('2026-12-03'), defaultName('2026-12-03'));
  assert.equal(defaultName('2026-12-03').source, 'default');
  const names = new Set(Array.from({ length: 30 }, (_, i) => defaultName(`2026-12-${String(i + 1).padStart(2, '0')}`).name));
  assert.ok(names.size > 10, 'plenty of variety');
});

function port(comments: CommentLike[]): CommentsPort {
  return {
    async topLevelComments() {
      return comments;
    },
    async appUsername() {
      return 'sniffari';
    },
  };
}

test("yesterday's comments name today's dog, once; deleting the comment takes the name away", async () => {
  const store = new FakeStore();
  await store.set(K.dayPost('2026-12-02'), 't3_yesterday');
  const named = await nameDay(store, port([c('t1_1', 'Mochi', 9), c('t1_2', 'Bagel', 3)]), '2026-12-03');
  assert.equal(named?.name, 'Mochi');
  assert.equal((await getDogName(store, '2026-12-03')).name, 'Mochi');
  // A second run keeps the first pick.
  assert.equal((await nameDay(store, port([c('t1_3', 'Turnip', 99)]), '2026-12-03'))?.name, 'Mochi');
  // The state the game loads carries the name and who chose it.
  const state = await getState({ store, now: new Date('2026-12-03T10:00:00Z') }, '2026-12-03', { userId: null, username: null });
  assert.deepEqual([state.dog.name, state.dog.by], ['Mochi', 'user_t1_1']);

  assert.equal(await forgetComment(store, 't1_1'), '2026-12-03');
  assert.equal((await getDogName(store, '2026-12-03')).source, 'default');
  assert.equal(await forgetComment(store, 't1_unknown'), null);
});

test('no post yesterday or no usable comment: the day keeps its default name', async () => {
  const store = new FakeStore();
  assert.equal(await nameDay(store, port([c('t1_1', 'Mochi', 9)]), '2026-12-03'), null);
  await store.set(K.dayPost('2026-12-02'), 't3_y');
  assert.equal(await nameDay(store, port([c('t1_1', 'great walk today, loved it', 9)]), '2026-12-03'), null);
  assert.deepEqual(await getDogName(store, '2026-12-03'), defaultName('2026-12-03'));
  await setDogName(store, '2026-12-04', { name: 'Olive', by: 'x', source: 'comment', commentId: 't1_7' });
  await setDogName(store, '2026-12-04', { name: 'Maple', by: 'y', source: 'comment', commentId: 't1_8' });
  assert.equal(await store.hGet(K.nameComments, 't1_7'), undefined, 'replacing a name forgets the old comment');
});
