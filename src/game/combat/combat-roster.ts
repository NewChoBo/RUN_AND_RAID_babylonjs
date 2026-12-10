import { createSkillCooldowns } from './skills/skill-cooldowns.ts';
import { activeSlow } from './crowd-control.ts';
import type { Combatant, CombatPoint, Team } from './combat-state.ts';
import type { HeroDefinition, HeroStats, HeroView } from '../heroes/hero-definition.ts';
import { PAWN_JUMP_BEHAVIOR } from '../pawn/movement/air-movement.ts';
import { resolveCombatJump } from './combatant-height.ts';
import type { HeroId } from '../heroes/hero-id.ts';

const emptyView: HeroView = Object.freeze({});

interface CombatEntrant {
  readonly hero: HeroId;
  readonly definition: HeroDefinition;
  readonly team: Team;
  readonly position: CombatPoint;
  readonly stats: HeroStats;
  readonly rageLoadout: Combatant['rageLoadout'];
  readonly modifiers: Combatant['modifiers'];
}

function makeCombatant(
  { hero, definition, team, position, stats, rageLoadout, modifiers }: CombatEntrant,
  slot: number,
  view: () => HeroView,
  tickRate: number,
): Combatant {
  const profile = definition.jump;
  const jumpBehavior = profile && resolveCombatJump(profile, tickRate);
  const combatant: Combatant = {
    spin: null,
    get spinTicks() {
      return this.spin?.remaining ?? 0;
    },
    dash: null,
    get heroView() {
      return view();
    },
    hero,
    slot,
    tickRate,
    team,
    ...(jumpBehavior && { [PAWN_JUMP_BEHAVIOR]: jumpBehavior }),
    ...position,
    hp: stats.hp,
    floor: 0,
    rage: 0,
    rageLoadout,
    modifiers,
    stats,
    lastStrike: null,
    lastWard: null,
    side: 0,
    brake: 0,
    yaw: 0,
    steeringStrength: 0,
    appliedBrake: 0,
    jumping: 0,
    air: null,
    jetFuel: undefined,
    leap: null,
    respawn: 0,
    respawnInvulnerableUntil: 0,
    untargetableUntil: 0,
    basic: 0,
    ...createSkillCooldowns(4),
    shield: 0,
    barrier: null,
    taunt: null,
    silenced: 0,
    slows: [],
    statEffects: [],
    afflictions: [],
    get slowed() {
      return activeSlow(this)?.ticks ?? 0;
    },
    stunned: 0,
    confused: 0,
    castInterruptions: 0,
    launchDuration: 0,
    staggered: 0,
    staggerGuard: 0,
    hasteTicks: 0,
    hastePercent: 0,
    blindUntil: 0,
    controlGuardUntil: 0,
    resistingControl: false,
    kills: 0,
    objectiveDamage: 0,
    deaths: 0,
    assists: 0,
  };
  jumpBehavior?.reset?.(combatant);
  return combatant;
}

export function createCombatRoster(entrants: readonly CombatEntrant[], tickRate: number) {
  const runtimes = entrants.map(({ definition }) => definition.create());
  const combatants = entrants.map((entrant, slot) =>
    makeCombatant(entrant, slot, () => runtimes[slot]!.events.view ?? emptyView, tickRate),
  );
  return { combatants, runtimes };
}
