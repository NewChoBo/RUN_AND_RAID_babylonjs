import type { HofTurret } from '../heroes/hero-definition.ts';
import type { RaidRunner, RaidTarget, Team } from '../raid-view.ts';

export interface RaidTurretVitals {
  readonly team: Team;
  readonly maxHp: number;
  readonly expiresAt: number;
  readonly contactRadius: number;
  hp: number;
}
export type DamageableTurret = HofTurret & { readonly vitals: RaidTurretVitals };
export type RaidDamageTarget = RaidTarget | DamageableTurret;

export function turretActive(turret: HofTurret, tick: number) {
  const vitals = turret.vitals;
  return !vitals || (vitals.hp > 0 && tick < vitals.expiresAt);
}

function isDamageable(turret: HofTurret, tick: number): turret is DamageableTurret {
  return turret.vitals !== undefined && turretActive(turret, tick);
}

export function raidDamageableTurrets(
  runners: readonly RaidRunner[],
  tick: number,
  excludeTeam?: Team,
) {
  const targets: DamageableTurret[] = [];
  for (const runner of runners) {
    if (runner.team === excludeTeam) continue;
    for (const turret of runner.heroView.turrets ?? []) {
      if (isDamageable(turret, tick)) targets.push(turret);
    }
  }
  return targets;
}
