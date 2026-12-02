import type { DefenseModifiers } from './damage.ts';

export interface RageLoadout {
  readonly counterRank?: number;
  readonly iceShieldRank?: number;
  readonly swiftRageBonus?: boolean;
}

export interface CombatLoadout extends RageLoadout {
  readonly ranks?: readonly [number, number, number];
}

export interface CombatModifiers extends DefenseModifiers {
  readonly hp?: number;
  readonly basicAttack?: number;
  readonly power?: number;
  readonly basicSpeedPercent?: number;
  readonly cooldownReductionPercent?: number;
  readonly moveSpeedPercent?: number;
  readonly basicDrainPercent?: number;
  readonly skillDrainPercent?: number;
  readonly ragePercent?: number;
  readonly regenPercent?: number;
}
