import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arenaHistoryLimit,
  listArenaRecords,
  saveArenaRecord,
} from '../../../src/platform/browser/storage/arena-history.ts';

function memoryStorage() {
  const entries = new Map();
  return {
    get length() {
      return entries.size;
    },
    key(index) {
      return [...entries.keys()][index] ?? null;
    },
    getItem(key) {
      return entries.get(key) ?? null;
    },
    setItem(key, value) {
      entries.set(key, value);
    },
    removeItem(key) {
      entries.delete(key);
    },
  };
}
const result = (endedAt, ownSlot = 0) => ({
  endedAt,
  ownSlot,
  winner: 0,
  scores: [3, 0],
  players: [
    { slot: 0, team: 0, hero: 'longshot', kills: 3, deaths: 0, assists: 0 },
    { slot: 1, team: 1, hero: 'longshot', kills: 0, deaths: 3, assists: 0 },
  ],
});

test('keeps completed rosters and distinct results saved at the same time', () => {
  const storage = memoryStorage();
  const first = result(50);
  saveArenaRecord(first, storage);
  first.players[0].kills = 0;
  saveArenaRecord(result(50, 1), storage);
  const saved = listArenaRecords(storage).sort((a, b) => a.ownSlot - b.ownSlot);
  assert.deepEqual(saved, [result(50), result(50, 1)]);
});

test('retains the latest twenty matches without touching other browser data', () => {
  const storage = memoryStorage();
  storage.setItem('preferences', 'keep');
  for (let i = arenaHistoryLimit + 1; i >= 0; i--) saveArenaRecord(result(i), storage);
  const records = listArenaRecords(storage);
  assert.equal(records.length, arenaHistoryLimit);
  assert.deepEqual(
    records.map((r) => r.endedAt),
    Array.from({ length: arenaHistoryLimit }, (_, i) => arenaHistoryLimit + 1 - i),
  );
  assert.equal(storage.getItem('preferences'), 'keep');
});

test('a damaged record does not hide earlier results; inaccessible storage reports an error', () => {
  const storage = memoryStorage();
  saveArenaRecord(result(1), storage);
  for (const mutate of [
    () => '{',
    (r) => JSON.stringify({ ...r, ownSlot: 2 }),
    (r) => {
      r.players[0].assists = -1;
      return JSON.stringify(r);
    },
  ]) {
    saveArenaRecord(result(2), storage);
    const key = storage.key(storage.length - 1);
    storage.setItem(key, mutate(result(2)));
  }
  assert.deepEqual(listArenaRecords(storage), [result(1)]);
  assert.throws(
    () =>
      listArenaRecords({
        get length() {
          throw new Error('denied');
        },
      }),
    /denied/,
  );
});
