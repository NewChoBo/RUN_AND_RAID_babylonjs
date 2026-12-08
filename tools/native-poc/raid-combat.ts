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
  combatAirMovementAt,
  standardJumpTicks,
} from '../../src/game/combat/movement/air-timing.ts';
import {
  directionFromYaw,
  pointAlongDirection,
} from '../../src/game/combat/projectiles/projectile-contact.ts';
import { authoredCombatHz } from '../../src/game/session/tick-time.ts';

const movement = combatAirMovementAt(authoredCombatHz);
const jumpTicks = standardJumpTicks(authoredCombatHz);
const singleJump = movement.createJump();
const doubleJump = movement.createJump(2);
const attackCooldown = authoredCombatHz / 5;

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
  movement.advance(state.air);
  state.position = pointAlongDirection(
    state.position,
    directionFromYaw(yaw),
    speed / authoredCombatHz,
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
      return state.air.jumping ? movement.fixedHeight(jumpTicks - state.air.jumping) : 0;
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
