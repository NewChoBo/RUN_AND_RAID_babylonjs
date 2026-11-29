import {
  HERO_IDS,
  ORIGINAL_HERO_IDS,
  isOriginalRaidHero,
  type RaidHero,
} from '../heroes/hero-id.ts';
import { battleOutfit } from '../../../content/raid/catalogs/battle-outfits.ts';
import {
  draftSkinOption,
  hasDraftCatalog,
  isSkillRanks,
  type RaidBattleLoadout,
} from '../../../content/raid/draft/draft-loadout.ts';
import { isGearPage } from '../../../content/raid/draft/equipment.ts';

import {
  RAID_ROOM_CAPACITY,
  minimumOnlineSeats,
  pickOrder,
  pickTimeMs,
  readyTimeMs,
  raidTeamOfSlot,
  seatOrder,
} from '../../../content/raid/session/match-format.ts';

export { pickTimeMs, readyTimeMs };

export function practiceRoster(
  hero: RaidHero,
  botPicks: readonly (RaidHero | undefined)[] = [],
): RaidHero[] {
  const runner = isOriginalRaidHero(hero) ? hero : ORIGINAL_HERO_IDS[0];
  const start = ORIGINAL_HERO_IDS.indexOf(runner) + 1;
  const taken = new Set([runner]);
  const bots = Array.from({ length: RAID_ROOM_CAPACITY - 1 }, (_, i) => {
    const pick = botPicks[i];
    if (!isOriginalRaidHero(pick) || taken.has(pick)) return undefined;
    taken.add(pick);
    return pick;
  });
  const available = [
    ...ORIGINAL_HERO_IDS.slice(start),
    ...ORIGINAL_HERO_IDS.slice(0, start),
  ].filter((pick) => !taken.has(pick));
  return [runner, ...bots.map((pick) => pick ?? available.shift()!)];
}

export interface DraftSeat {
  actor: number;
  hero: RaidHero | null;
  preferred?: RaidHero;
  outfit?: string;
  rageLoadout?: RaidBattleLoadout;
}
export interface RaidSeat extends DraftSeat {
  hero: RaidHero;
}

export function pickNumber(index: number) {
  return pickOrder.indexOf(index) + 1;
}

export interface DraftClock {
  actor: number | null;
  endsAt: number;
}

interface DraftIntent {
  actor: number;
  action: 'pick' | 'prefer';
  payload: unknown;
}

/** Resolve the deadline before considering a command received at that time. */
export function advanceRaidDraft(
  seats: DraftSeat[],
  previous: DraftClock | null,
  now: number,
  intent?: DraftIntent,
) {
  let clock = nextDraftClock(seats, previous, now);
  if (clock && now >= clock.endsAt) {
    if (clock.actor === null) return { clock, start: true };
    timeoutPick(seats, clock.actor);
    clock = nextDraftClock(seats, clock, now);
  }
  if (intent) {
    const { actor, action, payload } = intent;
    const choice = readDraftChoice(payload);
    if (action === 'pick' && (payload === null || choice))
      applyTurnPick(seats, clock, actor, choice?.hero ?? null, choice?.outfit, choice?.rageLoadout);
    if (action === 'prefer' && choice) {
      const seat = seats.find((s) => s.actor === actor);
      if (seat && !seat.hero) {
        seat.preferred = choice.hero;
        seat.outfit = choice.outfit;
        seat.rageLoadout = choice.rageLoadout;
      }
    }
  }
  return { clock: nextDraftClock(seats, clock, now), start: false };
}

/** Succession uses original draft order even after a transport compacts its actor list. */
export function nextRaidHost(roster: readonly RaidSeat[], eligible: ReadonlySet<number>) {
  return pickOrder.map((index) => roster[index]).find((seat) => seat && eligible.has(seat.actor))
    ?.actor;
}

/** All deadlines use the local monotonic clock. Only the room master advances turns. */
export function nextDraftClock(seats: DraftSeat[], previous: DraftClock | null, now: number) {
  if (seats.length < minimumOnlineSeats) return null;
  if (previous && seats.some((s) => s.actor === previous.actor && !s.hero)) return previous;
  const actor =
    pickOrder.map((index) => seats[index]).find((seat) => seat && !seat.hero)?.actor ?? null;
  if (previous?.actor === actor) return previous;
  return { actor, endsAt: now + (actor === null ? readyTimeMs : pickTimeMs) };
}

export function timeoutPick(seats: DraftSeat[], actor: number) {
  const seat = seats.find((s) => s.actor === actor);
  if (!seat) return;
  if (seat.preferred && applyPick(seats, actor, seat.preferred, seat.outfit, seat.rageLoadout))
    return;
  const hero = ORIGINAL_HERO_IDS.find((id) => !seats.some((s) => s.hero === id));
  if (applyPick(seats, actor, hero)) delete seat.preferred;
}

export function applyTurnPick(
  seats: DraftSeat[],
  clock: DraftClock | null,
  actor: number,
  hero: unknown,
  outfit?: string,
  rageLoadout?: RaidBattleLoadout,
) {
  if (hero !== null && clock && clock.actor !== actor) return false;
  return applyPick(seats, actor, hero, outfit, rageLoadout);
}

export function draftTeammates(seats: readonly DraftSeat[], actor: number) {
  const own = seats.findIndex((seat) => seat.actor === actor);
  if (own < 0) return [];
  const team = raidTeamOfSlot(seatOrder[own]!);
  return seats
    .filter((_, i) => i !== own && raidTeamOfSlot(seatOrder[i]!) === team)
    .map((seat) => seat.actor);
}

export function isHero(value: unknown): value is RaidHero {
  return HERO_IDS.some((hero) => hero === value);
}

export function isBattleLoadout(
  hero: unknown,
  value: unknown,
  legacy = false,
): value is RaidBattleLoadout {
  if (!isHero(hero) || !value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, field]) => {
    if (key === 'counterRank')
      return hero === 'rildin' && Number.isInteger(field) && field >= 1 && field <= 4;
    if (key === 'iceShieldRank')
      return hero === 'froze' && Number.isInteger(field) && field >= 1 && field <= 4;
    if (key === 'swiftRageBonus') return hero === 'swift' && typeof field === 'boolean';
    if (legacy || !hasDraftCatalog(hero)) return false;
    if (key === 'ranks') return isSkillRanks(field);
    if (key === 'gear') return isGearPage(field);
    return key === 'skinOption' && !!draftSkinOption(hero, field);
  });
}
export function isDraft(value: unknown): value is DraftSeat[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > RAID_ROOM_CAPACITY) return false;
  const claimed = new Set<RaidHero>();
  return value.every((seat, i) => {
    if (!seat || !Number.isSafeInteger(seat.actor) || seat.actor <= (i ? value[i - 1].actor : 0))
      return false;
    if (seat.preferred !== undefined && !isHero(seat.preferred)) return false;
    if (
      seat.rageLoadout !== undefined &&
      !isBattleLoadout(seat.hero ?? seat.preferred, seat.rageLoadout)
    )
      return false;
    if (
      seat.outfit !== undefined &&
      (!isHero(seat.hero ?? seat.preferred) ||
        !battleOutfit(seat.hero ?? seat.preferred, seat.outfit))
    )
      return false;
    if (seat.hero === null) return true;
    if (!isHero(seat.hero) || claimed.has(seat.hero)) return false;
    claimed.add(seat.hero);
    return true;
  });
}
export function isRaidRoster(value: unknown): value is RaidSeat[] {
  return (
    isDraft(value) && value.length >= minimumOnlineSeats && value.every((s) => s.hero !== null)
  );
}

function hasOriginalDraftChoices(seats: readonly DraftSeat[]) {
  return seats.every(
    ({ hero, preferred }) =>
      (hero === null || isOriginalRaidHero(hero)) &&
      (preferred === undefined || isOriginalRaidHero(preferred)),
  );
}

export function isPlayableRaidRoster(value: unknown): value is RaidSeat[] {
  return isRaidRoster(value) && hasOriginalDraftChoices(value);
}

export function readDraftSnapshot(value: unknown, now: number) {
  if (!value || typeof value !== 'object' || !('seats' in value) || !isDraft(value.seats))
    return null;
  const seats = value.seats;
  if (!hasOriginalDraftChoices(seats)) return null;
  if (!('turn' in value) || !('remaining' in value)) return null;
  const { turn, remaining } = value;
  if (seats.length === 1)
    return turn === null && remaining === null ? { seats, clock: null } : null;
  if (
    typeof remaining !== 'number' ||
    !Number.isFinite(remaining) ||
    remaining < 0 ||
    remaining > (turn === null ? readyTimeMs : pickTimeMs)
  )
    return null;
  if (turn !== null && typeof turn !== 'number') return null;
  if (turn === null ? !isRaidRoster(seats) : !seats.some((s) => s.actor === turn && !s.hero))
    return null;
  return { seats, clock: { actor: turn, endsAt: now + remaining } };
}
/** Authority preserves existing locks across joins, departures and lobby host changes. */
export function draftMembers(
  previous: readonly DraftSeat[],
  actors: readonly number[],
): DraftSeat[] {
  return [...actors]
    .sort((a, b) => a - b)
    .map((actor) => ({ actor, hero: null, ...previous.find((s) => s.actor === actor) }));
}
/** The room master checks the turn before accepting a claim. */
export function applyPick(
  seats: DraftSeat[],
  actor: number,
  hero: unknown,
  outfit?: string,
  rageLoadout?: RaidBattleLoadout,
): boolean {
  const seat = seats.find((s) => s.actor === actor);
  if (
    !seat ||
    (hero !== null &&
      (!isOriginalRaidHero(hero) ||
        seat.hero !== null ||
        seats.some((s) => s.hero === hero) ||
        (rageLoadout !== undefined && !isBattleLoadout(hero, rageLoadout)) ||
        (outfit !== undefined && !battleOutfit(hero, outfit))))
  )
    return false;
  if (hero === null && seat.hero) seat.preferred = seat.hero;
  seat.hero = hero;
  if (hero !== null) {
    if (rageLoadout === undefined) delete seat.rageLoadout;
    else seat.rageLoadout = rageLoadout;
    if (outfit === undefined) delete seat.outfit;
    else {
      seat.outfit = outfit;
      seat.preferred = hero;
    }
  }
  return true;
}

export function readDraftChoice(value: unknown) {
  if (!value || typeof value !== 'object' || !('hero' in value) || !isOriginalRaidHero(value.hero))
    return null;
  const outfit = 'outfit' in value ? value.outfit : undefined;
  if (outfit !== undefined && (typeof outfit !== 'string' || !battleOutfit(value.hero, outfit)))
    return null;
  if (!('rageLoadout' in value) || value.rageLoadout === undefined)
    return { hero: value.hero, outfit };
  return isBattleLoadout(value.hero, value.rageLoadout)
    ? { hero: value.hero, outfit, rageLoadout: value.rageLoadout }
    : null;
}
