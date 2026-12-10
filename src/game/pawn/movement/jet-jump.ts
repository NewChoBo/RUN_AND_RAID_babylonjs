import { actionLocked, type CrowdControlState } from '../../combat/crowd-control.ts';
import type { createPawnAirMovement, PawnAirState, PawnJumpBehavior } from './air-movement.ts';

export interface PawnJetState
  extends PawnAirState, Pick<CrowdControlState, 'stunned' | 'confused' | 'staggered'> {
  jetFuel?: number;
}

interface JetSettings {
  capacity: number;
  ceiling: number;
  liftPerTick: number;
  rechargePerTick: number;
  fuelPerTick?: number;
}

export function createPawnJetJump(
  movement: ReturnType<typeof createPawnAirMovement>,
  { capacity, ceiling, liftPerTick, rechargePerTick, fuelPerTick = 1 }: JetSettings,
) {
  function isFiring(pawn: Readonly<PawnJetState>) {
    return (
      !!pawn.air?.thrust && !!pawn.jetFuel && !actionLocked(pawn) && pawn.air.speed <= liftPerTick
    );
  }

  function heightAfter(pawn: Readonly<PawnJetState>, ticks: number) {
    if (isFiring(pawn)) return Math.min(ceiling, pawn.air!.height + liftPerTick * ticks);
  }

  const behavior: PawnJumpBehavior<PawnJetState> = {
    canResume: (pawn) => !!pawn.air && (pawn.jetFuel ?? 0) > 0,
    isFiring,
    reset(pawn) {
      pawn.jetFuel = capacity;
    },
    press(pawn, held) {
      if (pawn.air && !held) return false;
      const air = pawn.air ?? movement.startJump(pawn);
      air.thrust = held;
      return true;
    },
    release(pawn) {
      if (pawn.air) pawn.air.thrust = false;
    },
    heightAfter,
    advance(pawn) {
      if (!pawn.air && !pawn.jumping && pawn.jetFuel !== undefined)
        pawn.jetFuel = Math.min(capacity, pawn.jetFuel + rechargePerTick);
      if (pawn.air && actionLocked(pawn)) pawn.air.thrust = false;
      const height = heightAfter(pawn, 1);
      if (height === undefined) {
        movement.advance(pawn);
        return;
      }
      pawn.jetFuel = Math.max(0, pawn.jetFuel! - fuelPerTick);
      movement.finishTick(pawn, height, height < ceiling ? liftPerTick : 0);
    },
  };

  return { behavior, isFiring };
}
