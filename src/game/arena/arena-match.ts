import { createCombatRoster } from '../combat/combat-roster.ts';
import { combatantHeight } from '../combat/combatant-height.ts';
import {
  mapTerrain,
  terrainGround,
  terrainSight,
  terrainSkillGeometry,
} from '../combat/combat-terrain.ts';
import type { Combatant, CombatPoint, Team } from '../combat/combat-state.ts';
import { applyForcedMotion } from '../combat/movement/forced-motion.ts';
import { heroDefinition } from '../heroes/hero-catalog.ts';
import type { HeroId } from '../heroes/hero-id.ts';
import { FieldSession, type FieldInput } from '../session/field-session.ts';
import { FieldMatch } from '../session/field-match.ts';
import { buildTerrain } from '../terrain/build-terrain.ts';
import type { TerrainSpec } from '../terrain/terrain.ts';

import { idleFieldInput, type ArenaRoomRules, type ArenaSession } from './arena-session.ts';

export type ArenaStanding = Readonly<
  Pick<Combatant, 'slot' | 'team' | 'hero' | 'kills' | 'deaths' | 'assists'>
>;

export interface ArenaSpawn {
  readonly hero: HeroId;
  readonly spawn: Readonly<CombatPoint>;
  readonly facing: number;
}
export interface ArenaSeat extends ArenaSpawn {
  readonly team: Team;
}

/** Solo players each represent one side. Any number of allies can share a team in a team match. */
export function freeForAll(players: readonly ArenaSpawn[]): ArenaSeat[] {
  return players.map((player, team) => ({ ...player, team }));
}

export abstract class ArenaMatch implements ArenaSession {
  readonly terrain;
  readonly match: FieldMatch;
  readonly players: readonly FieldSession[];
  readonly map: TerrainSpec;
  protected constructor(
    seats: readonly ArenaSeat[],
    map: TerrainSpec,
    rules: ArenaRoomRules,
    respawnTicks: number,
  ) {
    const sides = new Set(seats.map((s) => s.team));
    if (sides.size < 2 || seats.some((s) => !Number.isSafeInteger(s.team) || s.team < 0))
      throw new RangeError('An arena needs at least two distinct nonnegative team IDs');
    if (seats.some(({ spawn, facing }) => ![spawn.x, spawn.z, facing].every(Number.isFinite)))
      throw new RangeError('Arena spawns and headings must be finite');
    const spawns = seats.map((s) => ({ ...s.spawn }));
    const headings = seats.map((s) => ({ facing: s.facing }));
    this.map = map;
    this.terrain = buildTerrain(map);
    const tickRate = rules.tickRate;
    const ground = mapTerrain(this.terrain, { speed: 5, radius: 0.45 });
    const geometry = terrainSkillGeometry(ground, tickRate);
    const roster = createCombatRoster(
      seats.map(({ hero, team, spawn }) => {
        const definition = heroDefinition(hero);
        return {
          hero,
          definition,
          stats: definition.stats,
          team,
          position: { ...spawn },
          runLimitX: Infinity,
          modifiers: {},
          rageLoadout: {},
        };
      }),
      tickRate,
    );
    this.match = new FieldMatch({
      roster,
      tickRate,
      rulesVersion: rules.version,
      ground: terrainGround(ground),
      sight: terrainSight(ground),
      skillGeometry: () => geometry,
      forward: (r) => headings[r.slot]!.facing,
      idleFacing: (r) => headings[r.slot]!.facing,
      hitRules: {
        knockoutVisibleTicks: tickRate * 3,
        assistWindowTicks: tickRate * 5,
        respawnTicks: () => respawnTicks,
        height: combatantHeight,
        forceMotion: (r, attacker, motion) =>
          applyForcedMotion(r, attacker, motion, (p) => ground.clip!(r, ground.bound(p), r.floor)),
      },
      respawn: { position: (slot) => ({ ...spawns[slot]! }), protectionTicks: () => tickRate },
    });
    this.players = headings.map(
      (directControl, playerSlot) =>
        new FieldSession(this.match, { playerSlot, directControl, terrain: this.terrain }),
    );
  }
  /** Detached per-seat counters, suitable for keeping after the match. */
  readStandings(): ArenaStanding[] {
    return this.match.combatants.map(({ slot, team, hero, kills, deaths, assists }) => ({
      slot,
      team,
      hero,
      kills,
      deaths,
      assists,
    }));
  }
  protected beforeStep?(tick: number): void;
  protected abstract settle(): void;
  step(orders: readonly FieldInput[]) {
    if (this.match.result) return;
    this.beforeStep?.(this.match.tick + 1);
    for (const player of this.players)
      player.applyInput(orders[player.playerSlot] ?? idleFieldInput());
    this.match.stepDirect(this.players.map((player) => orders[player.playerSlot]?.directBasic));
    this.settle();
  }
}
