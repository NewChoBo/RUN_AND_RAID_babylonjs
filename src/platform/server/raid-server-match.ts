import { startDelayMs } from '#content/raid/session/match-format.ts';
import { loadRaidHeroes } from '#game/raid/heroes/hero-catalog.ts';
import { RaidAuthority } from '#game/raid/session/raid-authority.ts';
import type { RaidSeat } from '#game/raid/session/raid-draft.ts';
import { RaidRound, raidRoundHeroes } from '#game/raid/session/raid-round.ts';
import type { RaidMatchOptions } from '#game/raid/raid-match.ts';

/** One server-owned match. The transport binds participants and schedules ticks. */
export async function createRaidServerMatch(
  roster: readonly RaidSeat[],
  now = () => performance.now(),
  matchOptions?: RaidMatchOptions,
) {
  const seats = structuredClone([...roster]);
  await loadRaidHeroes(raidRoundHeroes(seats));
  const round = new RaidRound(seats, undefined, undefined, matchOptions);
  const authority = new RaidAuthority(round, now() + startDelayMs);

  return {
    startDelayMs,
    tickRate: round.match.tickRate,
    get result() {
      return round.match.result;
    },
    submitInput(authenticatedActor: number, input: unknown) {
      return authority.enqueue(authenticatedActor, input, now());
    },
    setDeparted(actors: readonly number[]) {
      authority.setDeparted(actors);
    },
    advance() {
      return authority.advance(now());
    },
  };
}
