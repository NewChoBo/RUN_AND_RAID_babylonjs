import { RAID_ROOM_CAPACITY } from '../../../content/raid/session/match-format.ts';
import { HERO_IDS, type RaidHero } from '../../../game/raid/heroes/hero-id.ts';
import type { RaidReplayTape } from '../../../game/raid/replay/raid-replay.ts';
import { isSupportedRaidReplayVersion } from '../../../game/raid/replay/legacy/versions.ts';
import type { RaidView } from '../../../game/raid/raid-view.ts';

export const RAID_HISTORY_LIMIT = 20;
type MatchMode = 'practice' | 'online';
interface RunnerRecord {
  hero: RaidHero;
  outfit?: string;
  kills: number;
  deaths: number;
  assists: number;
  wagonDamage: number;
}
export interface RaidRecordSummary {
  id: string;
  endedAt: number;
  mode: MatchMode;
  slot: number;
  ticks: number;
  result: NonNullable<RaidView['result']>;
  damage: readonly [number, number];
  runners: readonly RunnerRecord[];
  replayVersion: number | null;
  replayAvailable: boolean;
}
type StoredSummary = Omit<RaidRecordSummary, 'replayAvailable'>;

const dbName = 'run-and-raid.history';
const summaries = 'summaries';
const tapes = 'replays';
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function isSummary(value: unknown): value is StoredSummary {
  if (!isObject(value)) return false;
  return (
    typeof value.id === 'string' &&
    isCount(value.endedAt) &&
    value.endedAt <= 8.64e15 &&
    (value.mode === 'practice' || value.mode === 'online') &&
    isCount(value.slot) &&
    value.slot < RAID_ROOM_CAPACITY &&
    isCount(value.ticks) &&
    value.ticks > 0 &&
    isObject(value.result) &&
    (value.result.reason === 'time' || value.result.reason === 'destruction') &&
    (value.result.winner === 'draw' || value.result.winner === 0 || value.result.winner === 1) &&
    Array.isArray(value.damage) &&
    value.damage.length === 2 &&
    Array.from(value.damage).every(isCount) &&
    (value.replayVersion === null || isCount(value.replayVersion)) &&
    Array.isArray(value.runners) &&
    value.runners.length === RAID_ROOM_CAPACITY &&
    Array.from(value.runners).every(
      (r) =>
        isObject(r) &&
        HERO_IDS.some((hero) => hero === r.hero) &&
        (r.outfit === undefined || typeof r.outfit === 'string') &&
        isCount(r.kills) &&
        isCount(r.deaths) &&
        isCount(r.assists) &&
        isCount(r.wagonDamage),
    )
  );
}

function displaySummary(summary: StoredSummary): RaidRecordSummary {
  return { ...summary, replayAvailable: isSupportedRaidReplayVersion(summary.replayVersion) };
}

function openHistory(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const records = db.createObjectStore(summaries, { keyPath: 'id' });
      records.createIndex('ended', ['endedAt', 'id']);
      db.createObjectStore(tapes);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact<T>(
  mode: IDBTransactionMode,
  operation: (records: IDBObjectStore, replays: IDBObjectStore) => () => T,
): Promise<T> {
  const db = await openHistory();
  try {
    const read = await new Promise<() => T>((resolve, reject) => {
      const tx = db.transaction([summaries, tapes], mode);
      tx.onabort = () => reject(tx.error);
      try {
        const result = operation(tx.objectStore(summaries), tx.objectStore(tapes));
        tx.oncomplete = () => resolve(result);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
    return read();
  } finally {
    db.close();
  }
}

/** Keep the lobby list cheap even when it contains twenty full-length matches. */
export async function listRaidRecords(): Promise<RaidRecordSummary[]> {
  return transact('readonly', (records) => {
    const rows = records.index('ended').getAll();
    return () => rows.result.filter(isSummary).reverse().map(displaySummary);
  });
}

export async function loadRaidReplay(id: string) {
  const [record, tape] = await transact('readonly', (records, replays) => {
    const row = records.get(id);
    const data = replays.get(id);
    return (): [unknown, unknown] => [row.result, data.result];
  });
  if (!isSummary(record)) return null;
  const { isRaidReplayTape } = await import('../../../game/raid/replay/raid-replay.ts');
  if (!isRaidReplayTape(tape)) return null;
  if (tape.version !== record.replayVersion || !matchesSummary(tape, record)) return null;
  return {
    summary: displaySummary(record),
    tape,
    slot: record.slot,
    outfits: record.runners.map((member) => member.outfit),
  };
}

function matchesSummary(tape: RaidReplayTape, record: StoredSummary) {
  return (
    isSupportedRaidReplayVersion(tape.version) &&
    tape.durationTicks === record.ticks &&
    tape.result.winner === record.result.winner &&
    tape.result.reason === record.result.reason &&
    record.damage.every((damage, team) => damage === tape.damage[team]) &&
    record.runners.every((r, slot) => r.hero === tape.heroes[slot])
  );
}

function storeRecord(record: StoredSummary, tape: RaidReplayTape | null) {
  return transact('readwrite', (records, replays) => {
    records.add(record);
    if (tape) replays.add(tape, record.id);
    // IndexedDB serializes writes from all tabs. Trim the same transaction's committed population.
    const keys = records.index('ended').getAllKeys();
    keys.onsuccess = () => {
      for (const id of keys.result.slice(0, Math.max(0, keys.result.length - RAID_HISTORY_LIMIT))) {
        records.delete(id);
        replays.delete(id);
      }
    };
    return () => displaySummary(record);
  });
}

/** Save only a settled match. A full device may still have room for the score sheet. */
export async function saveRaidRecord(
  view: RaidView,
  slot: number,
  mode: MatchMode,
  outfits: readonly (string | undefined)[],
  replay: RaidReplayTape | null,
): Promise<RaidRecordSummary | null> {
  if (!view.result) return null;
  try {
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
      n.toString(16).padStart(8, '0'),
    ).join('');
    const record: StoredSummary = {
      id,
      endedAt: Date.now(),
      mode,
      slot,
      ticks: view.tick,
      result: { ...view.result },
      damage: [view.damage[0]!, view.damage[1]!],
      runners: view.runners.map(({ hero, kills, deaths, assists, wagonDamage }, index) => ({
        hero,
        outfit: outfits[index],
        kills,
        deaths,
        assists,
        wagonDamage,
      })),
      replayVersion: null,
    };
    if (!isSummary(record)) return null;
    const tape = replay && matchesSummary(replay, record) ? replay : null;
    record.replayVersion = tape?.version ?? null;
    try {
      return await storeRecord(record, tape);
    } catch (error) {
      if (!tape || !isObject(error) || error.name !== 'QuotaExceededError') throw error;
      return await storeRecord({ ...record, replayVersion: null }, null);
    }
  } catch {
    return null;
  }
}
