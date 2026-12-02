import type { PawnPosition } from '../pawn/pawn.ts';
import type { CrowdControlEffect } from './crowd-control.ts';
import type { CombatEffectKind } from './effect-kind.ts';

export type ForcedMotion =
  | { readonly kind: typeof CombatEffectKind.KnockUp; readonly ticks: number }
  | {
      readonly kind: typeof CombatEffectKind.Push;
      readonly origin?: PawnPosition;
      readonly distance?: number;
    }
  | {
      readonly kind: typeof CombatEffectKind.Pull;
      readonly origin?: PawnPosition;
      readonly stopDistance?: number;
    };

/** Resolve base damage against the attacker's power at impact, then apply the defender's rules. */
export interface HitRule {
  readonly powerScale: number;
  readonly effectStage?: 'periodic';
  /** Ongoing pulses or automatic rounds use a quieter contact cue. */
  readonly recurring?: true;
  readonly control?: readonly CrowdControlEffect[];
  readonly forcedMotion?: ForcedMotion;
  readonly piercesShield?: true;
}

// Ellipse axes are in metres, in the frame of the moving projectile. A height limit is inclusive.
export interface ProjectileContact {
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly maxHeight?: number;
}
export interface ProjectileProfile {
  readonly reach: number;
  readonly speed: number;
  readonly angles: readonly number[];
  /** Dense volleys display the envelope between the outermost flight angles. */
  readonly guide?: 'sector';
  readonly hitPerArrow?: boolean;
  readonly repeatHitScale?: number;
  readonly pierceScale?: number;
  readonly pierces: boolean;
  readonly contact: ProjectileContact;
}
export interface ProjectileAttack {
  readonly kind: 'projectile';
  readonly splashRadius?: number;
  readonly windupTicks?: number;
  readonly flight: ProjectileProfile;
  readonly hit: HitRule;
}

export type FieldEffect =
  | { readonly kind: 'damageEnemies'; readonly hit: HitRule; readonly pullToCenter?: true }
  | { readonly kind: 'controlEnemies'; readonly control: readonly CrowdControlEffect[] }
  | { readonly kind: 'healAllies'; readonly powerScale: number };
export interface FieldPulse {
  readonly intervalTicks: number;
  readonly count: number;
  readonly effect: FieldEffect;
}
