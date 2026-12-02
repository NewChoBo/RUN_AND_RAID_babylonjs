import type { createPawnAirMovement, PawnJumpBehavior } from './air-movement.ts';
import { createPawnJetJump, type PawnJetState } from './jet-jump.ts';

interface JetProfile {
  readonly capacity: number;
  readonly ceilingMetres: number;
  readonly liftMetresPerSecond: number;
  readonly rechargePerSecond: number;
  readonly fuelPerSecond: number;
}

export type PawnJumpProfile =
  | { readonly maxJumps?: number; readonly jet?: never }
  | { readonly jet: JetProfile; readonly maxJumps?: never };

export function createPawnJumpResolver<
  State extends PawnJetState,
  View extends Readonly<PawnJetState>,
>(movementAt: (tickRate: number) => ReturnType<typeof createPawnAirMovement>) {
  const byProfile = new WeakMap<PawnJumpProfile, Map<number, PawnJumpBehavior<State, View>>>();

  return (profile: PawnJumpProfile, tickRate: number): PawnJumpBehavior<State, View> => {
    let byRate = byProfile.get(profile);
    if (!byRate) byProfile.set(profile, (byRate = new Map()));
    const cached = byRate.get(tickRate);
    if (cached) return cached;

    const movement = movementAt(tickRate);
    const { jet, maxJumps } = profile;
    const behavior = jet
      ? createPawnJetJump(movement, {
          capacity: jet.capacity,
          ceiling: jet.ceilingMetres,
          liftPerTick: jet.liftMetresPerSecond / tickRate,
          rechargePerTick: jet.rechargePerSecond / tickRate,
          fuelPerTick: jet.fuelPerSecond / tickRate,
        }).behavior
      : movement.createJump(maxJumps);
    byRate.set(tickRate, behavior);
    return behavior;
  };
}
