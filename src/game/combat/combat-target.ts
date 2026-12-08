import type { PawnPosition } from '../pawn/pawn.ts';
import type { ProjectileContact } from './attack-rule.ts';
import type { ShotDirection } from './projectiles/projectile-contact.ts';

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
  /** How high above the ground's zero the shot flies, where the ground has height. */
  readonly height?: number;
  readonly endHeight?: number;
}

/** A damage receiver can participate in collisions without opting into direct targeting. */
export interface Hittable<Id extends CombatTargetId = CombatTargetId> {
  readonly id: Id;
  readonly team?: number;
  /** First contact fraction in [0, 1], or null when the sweep misses. */
  projectileContact(sweep: ProjectileSweep): number | null;
  /**
   * Where the body stands when a splash at `from` lands, or null when the splash cannot reach it,
   * such as a body on a ledge above a shot flying `height` high.
   */
  splashPoint(
    from: PawnPosition,
    tick: number,
    fraction: number,
    height?: number,
  ): PawnPosition | null;
}
