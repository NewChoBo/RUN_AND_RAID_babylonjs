import type { EliminationEvent } from '../combat/elimination-log.ts';
import type {
  Team,
  CombatAction,
  CombatantView,
  CombatPoint,
  CombatTarget,
  HealingFlight,
  HealthChange,
} from '../combat/combat-state.ts';
import type { RaidCounter } from './arena/raid-boss.ts';
import type { RaidProjectile } from './combat/projectiles/raid-projectiles.ts';
import type { CombatView } from '../combat/combat-match.ts';

export {
  type CombatDash as RaidDash,
  type CombatPoint as RaidPoint,
  type CombatTarget as RaidTarget,
  type HealingFlight as RaidHealingFlight,
  type HealthChange as RaidHealthChange,
  type CombatAim as RaidAim,
  type CombatAction as RaidAction,
  type CombatPawn as RaidPawn,
  type Combatant as Runner,
  type CombatantView as RaidRunner,
  type Skill,
  type Team,
  respawnProtected as raidRespawnProtected,
} from '../combat/combat-state.ts';

export type RaidMovementPing = 'advance' | 'retreat';
export type RaidPing = RaidMovementPing | 'enemy1' | 'enemy2';
type RaidCall = Readonly<
  { from: number; until: number } & ({ target: number | 'wagon' } | { movement: RaidMovementPing })
>;

export interface RaidTraining {
  dummySlot: number;
  lastDamage: number;
  totalDamage: number;
}

export interface RaidView {
  actionTargetPoint?(slot: number, target: CombatTarget): CombatPoint | undefined;
  readonly training?: Readonly<RaidTraining>;
  readonly homingShots: CombatView['homingShots'];
  readonly healingFlights: readonly HealingFlight[];
  readonly healthChanges: readonly HealthChange[];
  readonly knockouts: readonly EliminationEvent[];
  readonly calls: readonly (RaidCall | null)[];
  readonly projectiles: readonly RaidProjectile[];
  /** Last position of each shot that ended on this tick. Zero remaining travel prevents overshoot. */
  readonly endedProjectiles: readonly RaidProjectile[];
  readonly actions: readonly CombatAction[];
  readonly areaImpacts: CombatView['areaImpacts'];
  readonly runners: readonly CombatantView[];
  readonly damage: readonly number[];
  readonly leadChanges: number;
  readonly tick: number;
  readonly result: Readonly<{ reason: 'destruction' | 'time'; winner: Team | 'draw' }> | null;
  readonly hazard: RaidCounter | null;
}

export function raidHasWagon(view: Pick<RaidView, 'training'>) {
  return !view.training;
}

export function activeTeamCall(view: RaidView, team: Team) {
  const call = view.calls[team];
  return call && !view.result && view.tick < call.until ? call : null;
}
