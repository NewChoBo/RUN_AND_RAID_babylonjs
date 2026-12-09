import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RAID_REPLAY_VERSION } from '../../../src/game/raid/raid-version.ts';
import {
  listRaidRecords,
  loadRaidReplay,
  saveRaidRecord,
} from '../../../src/platform/browser/storage/raid/raid-history.ts';

const heroes = ['hammer', 'alice', 'froze', 'longshot'];
function record(id, replayVersion) {
  return {
    id,
    replayVersion,
    endedAt: 1780000000000,
    mode: 'practice',
    slot: 0,
    ticks: 9000,
    result: { reason: 'time', winner: 'draw' },
    damage: [100, 100],
    runners: heroes.map((hero) => ({ hero, kills: 1, deaths: 1, assists: 0, wagonDamage: 50 })),
  };
}

/**
 * The ended match a stored row came from: the view names its members `combatants` and their
 * damage to the wagon `objectiveDamage`.
 */
function endedMatch(id) {
  const { runners, ...row } = record(id, null);
  const combatants = runners.map(({ wagonDamage, ...member }) => ({
    ...member,
    objectiveDamage: wagonDamage,
  }));
  return { ...row, combatants, tick: 9000 };
}

function installDb(t, open) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { value: { open }, configurable: true });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'indexedDB', previous);
    else delete globalThis.indexedDB;
  });
}

test('an unfinished match does not create a record, and unavailable storage does not interrupt a completed game', async (t) => {
  let opened = 0;
  installDb(t, () => {
    opened++;
    throw new DOMException('Storage access denied', 'SecurityError');
  });
  const match = new RaidMatch(heroes);
  assert.equal(await saveRaidRecord(match, 0, 'practice', [], null), null);
  assert.equal(opened, 0);
  const ended = endedMatch('test');
  assert.equal(await saveRaidRecord(ended, 0, 'online', [], null), null);
  assert.equal(opened, 1);
  await assert.rejects(listRaidRecords(), { name: 'SecurityError' });
});

test('the archive keeps the score of an older rules version and ignores malformed rows', async (t) => {
  const rows = [
    record('old', 38),
    record('first-release', 39),
    { ...record('invalid', null), runners: [] },
    { ...record('missing runner', null), runners: new Array(4) },
    record('previous', RAID_REPLAY_VERSION - 1),
    record('current', RAID_REPLAY_VERSION),
    record('future', RAID_REPLAY_VERSION + 1),
    record('score-only', null),
  ];
  let tapeReads = 0;
  const records = {
    index: () => ({ getAll: () => ({ result: rows }) }),
    get: (id) => ({ result: rows.find((row) => row.id === id) }),
  };
  installDb(t, () => {
    const request = {
      result: {
        close() {},
        transaction() {
          const tx = {
            objectStore: (name) =>
              name === 'summaries'
                ? records
                : {
                    get: () => {
                      tapeReads++;
                      return { result: null };
                    },
                  },
          };
          queueMicrotask(() => tx.oncomplete());
          return tx;
        },
      },
    };
    queueMicrotask(() => request.onsuccess());
    return request;
  });
  const history = await listRaidRecords();
  assert.deepEqual(
    history.map(({ id, replayVersion, replayAvailable }) => [id, replayVersion, replayAvailable]),
    [
      ['score-only', null, false],
      ['future', RAID_REPLAY_VERSION + 1, false],
      ['current', RAID_REPLAY_VERSION, true],
      ['previous', RAID_REPLAY_VERSION - 1, false],
      ['first-release', 39, false],
      ['old', 38, false],
    ],
  );
  assert.equal(tapeReads, 0);
  assert.equal(await loadRaidReplay('old'), null);
  assert.equal(await loadRaidReplay('first-release'), null);
});

test('a failed replay write retries the score sheet and evicts the same game from both stores', async (t) => {
  const erased = [[], []];
  const closed = [];
  const existing = Array.from({ length: 20 }, (_, n) => 'game-' + n);
  installDb(t, () => {
    const db = {
      close() {
        closed.push(true);
      },
      transaction() {
        let aborted = false,
          saved;
        const keys = {
          get result() {
            return [...existing, saved.id];
          },
        };
        const scores = {
          add(row) {
            saved = row;
          },
          index() {
            return { getAllKeys: () => keys };
          },
          delete: (key) => erased[0].push(key),
        };
        const tapes = {
          add() {
            throw new DOMException('Quota', 'QuotaExceededError');
          },
          delete: (key) => erased[1].push(key),
        };
        const tx = {
          abort() {
            aborted = true;
          },
          objectStore: (name) => (name === 'summaries' ? scores : tapes),
        };
        queueMicrotask(() => {
          if (aborted) tx.onabort();
          else {
            keys.onsuccess();
            tx.oncomplete();
          }
        });
        return tx;
      },
    };
    const request = { result: db };
    queueMicrotask(() => request.onsuccess());
    return request;
  });
  const view = endedMatch('sample');
  const tape = {
    version: RAID_REPLAY_VERSION,
    tickRate: 30,
    durationTicks: view.tick,
    result: view.result,
    damage: view.damage,
    humanSlots: [0],
    heroes,
    events: [],
    loadouts: heroes.map(() => ({})),
  };
  const summary = await saveRaidRecord(view, 0, 'practice', [], tape);
  assert.equal(summary.replayAvailable, false);
  assert.equal(summary.replayVersion, null);
  assert.deepEqual(summary.result, view.result);
  assert.deepEqual(erased, [['game-0'], ['game-0']]);
  assert.equal(closed.length, 2);
});
