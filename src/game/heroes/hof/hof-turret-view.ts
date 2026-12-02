import type { RaidSoundCue } from '#content/raid/battle/sound-assets.ts';
import type { RaidDeployable } from '../../raid/combat/raid-deployables.ts';
import type { HeroView } from '../../raid/heroes/hero-definition.ts';
import type { RaidPoint, RaidTarget } from '../../raid/raid-view.ts';

export type TurretSlot = 0 | 1 | 2;

export interface HofTurretEvent extends Readonly<RaidPoint> {
  readonly turretId: number;
  readonly slot: TurretSlot;
  readonly tick: number;
}

/** Frost rounds update their destination until arrival. Other shots capture it at release. */
export interface HofTurretShot extends HofTurretEvent, RaidSoundCue {
  readonly from: Readonly<RaidPoint>;
  readonly target: RaidTarget;
  readonly toY: number;
  readonly overload: boolean;
  readonly impactTick: number;
}

export interface HofTurretDetails {
  readonly slot: TurretSlot;
  target?: RaidTarget;
  /** First tick of uninterrupted contact with the electric turret's current target. */
  contactSince?: number;
  shot?: HofTurretShot;
}

export interface HofTurret extends Omit<RaidDeployable, 'removed'>, HofTurretDetails {}

export interface HofTurretView {
  readonly kind: 'hof';
  readonly turrets: readonly HofTurret[];
  readonly turretShots: readonly HofTurretShot[];
  readonly blasts: readonly HofTurretEvent[];
}

export function hofTurretView(view: HeroView) {
  return view.characterState?.kind === 'hof' ? (view.characterState as HofTurretView) : undefined;
}
