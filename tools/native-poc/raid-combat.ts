import {
  applyDamage,
  damageAfterDefense,
  type DamageTarget,
} from '../../src/game/combat/damage/damage.ts';
import {
  advanceSkillCooldowns,
  createSkillCooldowns,
  startSkillCooldown,
} from '../../src/game/combat/skills/skill-cooldowns.ts';
import type { PawnAirState } from '../../src/game/pawn/movement/air-movement.ts';
import {
  createRaidJump,
  jumpHeight,
  RAID_JUMP_TICKS,
  raidAirMovement,
} from '../../src/game/raid/movement/air-movement.ts';
import {
  raidDirectionFromYaw,
  raidPointAlongDirection,
} from '../../src/game/raid/movement/raid-movement-input.ts';
import { RAID_HZ } from '../../src/game/raid/raid-rules.ts';

const singleJump = createRaidJump();
const doubleJump = createRaidJump(2);
const attackCooldown = RAID_HZ / 5;

function createState(allowAirJump: boolean) {
  const air: PawnAirState = { jumping: 0, launchDuration: 0, air: null };
  const target: DamageTarget = { hp: 250, barrier: { amount: 80 } };
  return {
    tick: 0,
    position: { x: 0, z: 0 },
    target,
    skills: createSkillCooldowns(1),
    air,
    jump: allowAirJump ? doubleJump : singleJump,
  };
}

let state = createState(false);

export function reset(allowAirJump: boolean): void {
  state = createState(allowAirJump);
}

/** Scripted encounter: steering, standard jump and one stationary target already in range. */
export function step(
  yaw: number,
  speed: number,
  jumpPressed: boolean,
  attackPressed: boolean,
): void {
  state.tick += 1;
  advanceSkillCooldowns(state.skills);
  raidAirMovement.advance(state.air);
  state.position = raidPointAlongDirection(
    state.position,
    raidDirectionFromYaw(yaw),
    speed / RAID_HZ,
  );

  if (jumpPressed && (state.air.jumping === 0 || state.jump.canAirJump?.(state.air))) {
    state.jump.press(state.air, true);
  }
  if (attackPressed && state.target.hp > 0 && state.skills.cooldowns[0] === 0) {
    const damage = damageAfterDefense(75, 30, 0, 0);
    applyDamage(state.target, damage);
    startSkillCooldown(state.skills, 0, attackCooldown);
  }
}

/** Scalar snapshot fields shared by the native and WASM hosts. */
export function read(field: number): number {
  switch (field) {
    case 0:
      return state.tick;
    case 1:
      return state.position.x;
    case 2:
      return state.position.z;
    case 3:
      if (state.air.air) return state.air.air.height;
      return state.air.jumping ? jumpHeight(RAID_JUMP_TICKS - state.air.jumping) : 0;
    case 4:
      return state.air.jumping;
    case 5:
      return state.target.hp;
    case 6:
      return state.target.barrier?.amount ?? -1;
    case 7:
      return state.skills.cooldowns[0] ?? 0;
    default:
      return 0;
  }
}
