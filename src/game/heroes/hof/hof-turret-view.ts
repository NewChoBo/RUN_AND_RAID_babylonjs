import type { CombatSoundCue } from '#content/combat/sound-assets.ts';
import type { Deployable } from '../../combat/deployables.ts';
import type { HeroView } from '../hero-definition.ts';
import type { CombatPoint, CombatTarget } from '../../combat/combat-state.ts';

export type TurretSlot = 0 | 1 | 2;

export interface HofTurretEvent extends Readonly<CombatPoint> {
  readonly turretId: number;
  readonly slot: TurretSlot;
  readonly tick: number;
}

export interface HofTurretBlast extends HofTurretEvent {
  readonly radius: number;
}

/** Traveling rounds update their destination until arrival or cancellation. */
export interface HofTurretShot extends HofTurretEvent, CombatSoundCue {
  readonly from: Readonly<CombatPoint>;
  readonly target: CombatTarget;
  readonly toY: number;
  readonly overload: boolean;
  readonly impactTick: number;
  readonly cancelledAt?: number;
}

export interface HofTurretDetails {
  readonly slot: TurretSlot;
  target?: CombatTarget;
  /** First tick of uninterrupted contact with the electric turret's current target. */
  contactSince?: number;
  shot?: HofTurretShot;
}

export interface HofTurret extends Omit<Deployable, 'removed'>, HofTurretDetails {}

export interface HofTurretView {
  readonly kind: 'hof';
  readonly turrets: readonly HofTurret[];
  readonly turretShots: readonly HofTurretShot[];
  readonly blasts: readonly HofTurretBlast[];
}

export function hofTurretView(view: HeroView) {
  return view.characterState?.kind === 'hof' ? (view.characterState as HofTurretView) : undefined;
}
