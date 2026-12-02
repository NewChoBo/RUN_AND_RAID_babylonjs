import type { PawnPosition } from '../pawn/pawn.ts';
import type { ProjectileContact } from './attack-rule.ts';
import type { ShotDirection } from './projectile-contact.ts';

export type CombatTargetId = string | number;

export interface Targetable<Id extends CombatTargetId = CombatTargetId> {
  readonly id: Id;
  aimPoint(from: PawnPosition, tick: number): PawnPosition;
  aimHeight(tick: number): number;
}

export interface ProjectileSweep {
  readonly from: PawnPosition;
  readonly to: PawnPosition;
  readonly delta: PawnPosition;
  readonly direction: ShotDirection;
  readonly travel: number;
  readonly tick: number;
  readonly profile: ProjectileContact;
}

/** A damage receiver can participate in collisions without opting into direct targeting. */
export interface Hittable<Id extends CombatTargetId = CombatTargetId> {
  readonly id: Id;
  readonly team?: number;
  /** First contact fraction in [0, 1], or null when the sweep misses. */
  projectileContact(sweep: ProjectileSweep): number | null;
  splashPoint(from: PawnPosition, tick: number, fraction: number): PawnPosition;
}
