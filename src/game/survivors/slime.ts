import type { CombatMatch } from '../combat/combat-match.ts';
import { boundSurvivalPoint, SURVIVAL_MOVE_SPEED } from './field-movement.ts';

export const slime = {
  hp: 48,
  damage: 9,
  speed: 3.4,
  reach: 1.65,
  windupSeconds: 0.45,
  targetHeight: 0.75,
  cycleSeconds: 1.35,
  respawnSeconds: 4,
} as const;

export function slimeSpawn(player: { x: number; z: number }) {
  return boundSurvivalPoint({ x: player.x, z: player.z + (player.z > 48 ? -9 : 9) });
}

export function slimeAttack(match: Pick<CombatMatch, 'actions'>, slot: number) {
  const actions = match.actions;
  for (let index = actions.length - 1; index >= 0; index--) {
    const cue = actions[index]!;
    if (cue.slot !== slot || cue.skill !== 'basic') continue;
    if (cue.releaseTick === undefined || cue.cancelledAt !== undefined) return;
    return cue;
  }
}

export function steerSlime(match: CombatMatch) {
  const [player, enemy] = match.runners;
  if (!player || !enemy || enemy.respawn) return;
  const dx = player.x - enemy.x;
  const dz = player.z - enemy.z;
  const gap = Math.hypot(dx, dz);
  const attack = slimeAttack(match, enemy.slot);
  const windingUp = attack && attack.releaseTick! > match.tick;
  const speed =
    player.respawn || windingUp
      ? 0
      : Math.min(slime.speed, Math.max(0, gap - slime.reach * 0.8) * match.tickRate);
  const strength = speed / SURVIVAL_MOVE_SPEED;
  match.applyMovement(enemy.slot, {
    side: strength,
    brake: 0,
    yaw: gap > 0 && !windingUp ? Math.atan2(dx, dz) : enemy.yaw,
    steeringStrength: strength,
  });
}
