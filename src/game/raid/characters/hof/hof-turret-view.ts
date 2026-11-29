import type { RaidDeployable, RaidDeployableVitals } from '../../combat/raid-deployables.ts';
import type { RaidPoint, RaidTarget } from '../../raid-view.ts';
import type { HeroView } from '../../heroes/hero-definition.ts';

export type TurretSlot = 0 | 1 | 2;

export interface HofTurretEvent extends Readonly<RaidPoint> {
  readonly turretId: number;
  readonly slot: TurretSlot;
  readonly tick: number;
}

/** Frost rounds update their destination until arrival. Other shots capture it at release. */
export interface HofTurretShot extends HofTurretEvent {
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

export interface HofTurret extends Omit<RaidDeployable, 'vitals' | 'removed'>, HofTurretDetails {
  /** Replays from before v60 have no turret health or expiration. */
  readonly vitals?: RaidDeployableVitals;
}

export interface HofTurretView {
  readonly kind: 'hof';
  readonly turrets: readonly HofTurret[];
  readonly turretShots: readonly HofTurretShot[];
  readonly blasts: readonly HofTurretEvent[];
}

export function hofTurretView(view: HeroView) {
  return view.characterState?.kind === 'hof' ? (view.characterState as HofTurretView) : undefined;
}
