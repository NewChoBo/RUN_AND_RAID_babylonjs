import { createCombatRoster } from '../combat/combat-roster.ts';
import { combatantHeight } from '../combat/combatant-height.ts';
import {
  mapTerrain,
  terrainGround,
  terrainSight,
  terrainSkillGeometry,
} from '../combat/combat-terrain.ts';
import type { Team } from '../combat/combat-state.ts';
import { applyForcedMotion } from '../combat/movement/forced-motion.ts';
import { heroDefinition } from '../heroes/hero-catalog.ts';
import type { HeroId } from '../heroes/hero-id.ts';
import { FieldSession, type FieldInput } from '../session/field-session.ts';
import { FieldMatch } from '../session/field-match.ts';
import { buildTerrain } from '../terrain/build-terrain.ts';
import type { TerrainSpec } from '../terrain/terrain.ts';

import { idleFieldInput, type ArenaSession } from './arena-session.ts';

export const deathmatchRoom = { mode: 'team-deathmatch', version: 1, tickRate: 30 } as const;
const { tickRate: arenaHz, version: arenaRulesVersion } = deathmatchRoom;
export const deathmatchRules = { scoreLimit: 3, timeLimitTicks: 180 * arenaHz };
export const courtyard: TerrainSpec = {
  id: 'courtyard',
  sizeX: 28,
  sizeZ: 32,
  cell: 0.5,
  base: 0,
  spawn: { x: 0, z: -4 },
  shapes: [
    { kind: 'platform', x: -5, z: -2, halfX: 1.5, halfZ: 1, top: 1 },
    { kind: 'platform', x: 5, z: 2, halfX: 1.5, halfZ: 1, top: 1 },
    { kind: 'wall', x: -8, z: 4, halfX: 0.8, halfZ: 2, top: 2.5 },
    { kind: 'wall', x: 8, z: -4, halfX: 0.8, halfZ: 2, top: 2.5 },
    { kind: 'wall', x: -13.5, z: 0, halfX: 0.5, halfZ: 16, top: 2.8 },
    { kind: 'wall', x: 13.5, z: 0, halfX: 0.5, halfZ: 16, top: 2.8 },
    { kind: 'wall', x: 0, z: -15.5, halfX: 14, halfZ: 0.5, top: 2.8 },
    { kind: 'wall', x: 0, z: 15.5, halfX: 14, halfZ: 0.5, top: 2.8 },
  ],
};
export class TeamDeathmatch implements ArenaSession {
  readonly terrain = buildTerrain(courtyard);
  readonly match: FieldMatch;
  readonly players: readonly FieldSession[];
  readonly scores: [number, number] = [0, 0];
  readonly rules: typeof deathmatchRules;
  constructor(heroes: readonly [HeroId, HeroId], rules = deathmatchRules) {
    this.rules = rules;
    const spawn = (slot: number) => ({ x: 0, z: slot === 0 ? -4 : 4 });
    const headings = heroes.map((_, i) => ({ facing: i === 0 ? 0 : Math.PI }));
    const ground = mapTerrain(this.terrain, { speed: 5, radius: 0.45 });
    const geometry = terrainSkillGeometry(ground, arenaHz);
    const roster = createCombatRoster(
      heroes.map((hero, slot) => {
        const definition = heroDefinition(hero);
        return {
          hero,
          definition,
          stats: definition.stats,
          team: slot as Team,
          position: spawn(slot),
          runLimitX: Infinity,
          modifiers: {},
          rageLoadout: {},
        };
      }),
      arenaHz,
    );
    this.match = new FieldMatch({
      roster,
      tickRate: arenaHz,
      rulesVersion: arenaRulesVersion,
      ground: terrainGround(ground),
      sight: terrainSight(ground),
      skillGeometry: () => geometry,
      forward: (r) => headings[r.slot]!.facing,
      idleFacing: (r) => headings[r.slot]!.facing,
      hitRules: {
        knockoutVisibleTicks: arenaHz * 3,
        assistWindowTicks: arenaHz * 5,
        respawnTicks: () => arenaHz * 2,
        height: combatantHeight,
        forceMotion: (r, attacker, motion) =>
          applyForcedMotion(r, attacker, motion, (p) => ground.clip!(r, ground.bound(p), r.floor)),
      },
      respawn: { position: spawn, protectionTicks: () => arenaHz },
    });
    this.players = headings.map(
      (directControl, playerSlot) =>
        new FieldSession(this.match, { playerSlot, directControl, terrain: this.terrain }),
    );
  }
  step(orders: readonly FieldInput[]) {
    if (this.match.result) return;
    for (const player of this.players)
      player.applyInput(orders[player.playerSlot] ?? idleFieldInput());
    this.match.stepDirect(orders.map((input) => input.directBasic));
    for (const hit of this.match.knockouts) {
      if (hit.tick !== this.match.tick || hit.attacker === null) continue;
      const side = this.match.runners[hit.attacker]!.team;
      if (this.match.runners[hit.victim]!.team !== side) this.scores[side]++;
    }
    const [blue, red] = this.scores;
    if (
      Math.max(blue, red) >= this.rules.scoreLimit ||
      this.match.tick >= this.rules.timeLimitTicks
    )
      this.match.end('score', blue === red ? 'draw' : blue > red ? 0 : 1);
  }
}
