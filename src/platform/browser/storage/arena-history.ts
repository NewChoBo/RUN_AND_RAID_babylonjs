import type { ArenaStanding } from '#game/arena/arena-match.ts';
import { isOriginalHero } from '#game/heroes/hero-id.ts';

export interface ArenaRecord {
  readonly endedAt: number;
  readonly ownSlot: number;
  readonly winner: number | 'draw';
  readonly scores: readonly [number, number];
  readonly players: readonly ArenaStanding[];
}

export const arenaHistoryLimit = 20;
const prefix = 'run-and-raid.arena.result.v1.';
function keys(storage: Storage) {
  const found: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) found.push(key);
  }
  return found.sort().reverse();
}

const count = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
function valid(value: unknown): value is ArenaRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<ArenaRecord>;
  return (
    count(r.endedAt) &&
    r.endedAt <= 8.64e15 &&
    count(r.ownSlot) &&
    (r.winner === 0 || r.winner === 1 || r.winner === 'draw') &&
    Array.isArray(r.scores) &&
    r.scores.length === 2 &&
    r.scores.every(count) &&
    Array.isArray(r.players) &&
    r.ownSlot < r.players.length &&
    r.players.every(
      (p, i) =>
        p &&
        p.slot === i &&
        (p.team === 0 || p.team === 1) &&
        isOriginalHero(p.hero) &&
        count(p.kills) &&
        count(p.deaths) &&
        count(p.assists),
    )
  );
}

/** Each result has its own key so two tabs finishing concurrently keep both matches. */
export function saveArenaRecord(record: ArenaRecord, storage: Storage = window.localStorage) {
  const key = prefix + String(record.endedAt).padStart(16, '0') + '.' + crypto.randomUUID();
  storage.setItem(key, JSON.stringify(record));
  for (const expired of keys(storage).slice(arenaHistoryLimit)) storage.removeItem(expired);
}
export function listArenaRecords(storage: Storage = window.localStorage): ArenaRecord[] {
  const records: ArenaRecord[] = [];
  for (const key of keys(storage)) {
    const raw = storage.getItem(key);
    if (!raw) continue;
    try {
      const value: unknown = JSON.parse(raw);
      if (valid(value)) records.push(value);
    } catch {
      /* Skip a damaged entry; older results are still readable. */
    }
    if (records.length === arenaHistoryLimit) break;
  }
  return records;
}
