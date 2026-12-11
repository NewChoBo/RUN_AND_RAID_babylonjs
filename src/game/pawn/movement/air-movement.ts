import { clamp } from '../../../shared/math.ts';

const AIR_JUMPS = Symbol('pawn air jumps');
export const PAWN_JUMP_BEHAVIOR = Symbol('pawn jump behavior');

export interface AirMovement {
  height: number;
  speed: number;
  elapsed: number;
  [AIR_JUMPS]?: number;
  second: boolean;
  thrust: boolean;
  interrupted?: true;
}

export interface PawnAirState {
  jumping: number;
  /** The active skill owns the timer so the input lock expires with the effect. */
  jumpLock?: { readonly remaining: number };
  launchDuration: number;
  air: AirMovement | null;
}

export interface PawnJumpBehavior<
  State extends PawnAirState,
  View extends Readonly<PawnAirState> = Readonly<State>,
> {
  canAirJump?(pawn: View): boolean;
  canResume?(pawn: View): boolean;
  isFiring?(pawn: View): boolean;
  press(pawn: State, held: boolean): boolean;
  release?(pawn: State): void;
  reset?(pawn: State): void;
  advance?(pawn: State): void;
  heightAfter?(pawn: View, ticks: number): number | undefined;
}

export function createPawnAirMovement(jumpTicks: number, apexMetres: number) {
  const impulse = (4 * apexMetres) / jumpTicks;
  const gravity = (2 * impulse) / jumpTicks;

  function flightTicks(height: number, speed: number) {
    return Math.ceil((speed + Math.sqrt(speed * speed + 2 * gravity * height)) / gravity - 1e-8);
  }

  /**
   * A body thrown up `apexMetres` above `height` under the jump's gravity: its upward speed per
   * tick and the ticks until it is back on the ground.
   */
  function launch(height: number, apexMetres: number) {
    const speed = Math.sqrt(2 * gravity * Math.max(0, apexMetres));
    return { speed, ticks: Math.max(1, flightTicks(height, speed)) };
  }

  function fixedHeight(ticks: number, duration = jumpTicks, fromHeight = 0) {
    const t = clamp(ticks / duration, 0, 1);
    return 4 * apexMetres * t * (1 - t) + fromHeight * t * t;
  }

  function ballisticHeight(air: AirMovement, ticks: number) {
    return Math.max(0, air.height + air.speed * ticks - (gravity * ticks * ticks) / 2);
  }

  function startJump(pawn: PawnAirState) {
    const height = pawn.air?.height ?? 0;
    const used = (pawn.air?.[AIR_JUMPS] ?? 0) + 1;
    const air = {
      height,
      speed: impulse,
      elapsed: 0,
      [AIR_JUMPS]: used,
      second: used > 1,
      thrust: false,
    };
    pawn.air = air;
    pawn.jumping = flightTicks(height, impulse);
    return air;
  }

  function startFall(pawn: PawnAirState, height: number, speed: number) {
    pawn.air = {
      height,
      speed,
      elapsed: jumpTicks / 2,
      second: false,
      thrust: false,
      interrupted: true,
    };
    pawn.jumping = Math.max(1, flightTicks(height, speed));
  }

  function finishTick(pawn: PawnAirState, height: number, speed: number) {
    const air = pawn.air!;
    air.height = height;
    air.speed = speed;
    air.elapsed++;
    pawn.jumping = height > 1e-8 ? Math.max(1, flightTicks(height, speed)) : 0;
    if (!pawn.jumping) pawn.air = null;
  }

  function advance(pawn: PawnAirState) {
    const air = pawn.air;
    if (air) finishTick(pawn, ballisticHeight(air, 1), air.speed - gravity);
    else if (pawn.jumping && !pawn.launchDuration) pawn.jumping--;
  }

  const standardJump: PawnJumpBehavior<PawnAirState> = {
    press(pawn) {
      pawn.jumping = jumpTicks;
      return true;
    },
  };

  function createJump(maxJumps = 1): PawnJumpBehavior<PawnAirState> {
    if (maxJumps === 1) return standardJump;
    return {
      canAirJump: (pawn) =>
        !!pawn.air && !pawn.air.interrupted && (pawn.air[AIR_JUMPS] ?? 0) < maxJumps,
      press(pawn) {
        startJump(pawn);
        return true;
      },
    };
  }

  return {
    advance,
    ballisticHeight,
    createJump,
    finishTick,
    fixedHeight,
    launch,
    startFall,
    startJump,
  };
}
