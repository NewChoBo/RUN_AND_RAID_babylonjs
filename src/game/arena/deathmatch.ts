import { courtyard } from '#content/terrain/courtyard.ts';
import type { HeroId } from '../heroes/hero-id.ts';
import { ArenaMatch, type ArenaSeat } from './arena-match.ts';
export const deathmatchRoom = { mode: 'team-deathmatch', version: 2, tickRate: 30 } as const;
export const deathmatchRules = { scoreLimit: 3, timeLimitTicks: 180 * deathmatchRoom.tickRate };

const spawnColumns = [0, -2, 2, -4, 4];
const spawnRows = [4, 7, 10];
export const courtyardTeamCapacity = spawnRows.length * spawnColumns.length;

/** Pair consecutive entrants across the courtyard. Combat slots stay stable after a departure. */
export function teamDeathmatchSeats(heroes: readonly HeroId[]): ArenaSeat[] {
  if (heroes.length < 2 || heroes.length % 2 || heroes.length > courtyardTeamCapacity * 2)
    throw new RangeError('The courtyard needs two equal teams with a spawn for every player');
  return heroes.map((hero, slot) => {
    const team = slot % 2;
    const member = Math.floor(slot / 2);
    const depth = spawnRows[Math.floor(member / spawnColumns.length)]!;
    return {
      hero,
      team,
      spawn: { x: spawnColumns[member % spawnColumns.length]!, z: team === 0 ? -depth : depth },
      facing: team === 0 ? 0 : Math.PI,
    };
  });
}

export class Deathmatch extends ArenaMatch {
  readonly #scores = new Map<number, number>();
  readonly rules: typeof deathmatchRules;
  constructor(seats: readonly ArenaSeat[], rules = deathmatchRules, map = courtyard) {
    super(seats, map, deathmatchRoom, deathmatchRoom.tickRate * 2);
    if (
      !Number.isSafeInteger(rules.scoreLimit) ||
      rules.scoreLimit <= 0 ||
      !Number.isSafeInteger(rules.timeLimitTicks) ||
      rules.timeLimitTicks <= 0
    )
      throw new RangeError('Invalid deathmatch limits');
    this.rules = { ...rules };
    for (const { team } of seats) this.#scores.set(team, 0);
  }
  get scores(): ReadonlyMap<number, number> {
    return this.#scores;
  }
  protected settle() {
    for (const hit of this.match.knockouts) {
      if (hit.tick !== this.match.tick || hit.attacker === null) continue;
      const team = this.match.combatants[hit.attacker]!.team;
      if (team !== this.match.combatants[hit.victim]!.team)
        this.#scores.set(team, this.#scores.get(team)! + 1);
    }
    const high = Math.max(...this.scores.values());
    if (high < this.rules.scoreLimit && this.match.tick < this.rules.timeLimitTicks) return;
    const leaders = [...this.scores].filter(([, score]) => score === high);
    this.match.end('score', leaders.length === 1 ? leaders[0]![0] : 'draw');
  }
}
