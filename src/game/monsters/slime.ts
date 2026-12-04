import type { CombatMatch } from '../combat/combat-match.ts';

/** A slime's body and bite. Where it appears, what it chases and when it returns are the mode's. */
export const slime = {
  hp: 48,
  damage: 9,
  speed: 3.4,
  reach: 1.65,
  windupSeconds: 0.45,
  targetHeight: 0.75,
  cycleSeconds: 1.35,
} as const;

/** The bite the slime in `slot` is winding up or has just released. */
export function slimeAttack(match: Pick<CombatMatch, 'actions'>, slot: number) {
  const actions = match.actions;
  for (let index = actions.length - 1; index >= 0; index--) {
    const cue = actions[index]!;
    if (cue.slot !== slot || cue.skill !== 'basic') continue;
    if (cue.releaseTick === undefined || cue.cancelledAt !== undefined) return;
    return cue;
  }
}

/**
 * Close on the combatant in `prey` and stand still while a bite winds up. `runSpeed` is how
 * far full steering carries a body on this ground, in metres per second.
 */
export function steerSlime(match: CombatMatch, slot: number, prey: number, runSpeed: number) {
  const player = match.runners[prey];
  const enemy = match.runners[slot];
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
  const strength = speed / runSpeed;
  match.applyMovement(enemy.slot, {
    side: strength,
    brake: 0,
    yaw: gap > 0 && !windingUp ? Math.atan2(dx, dz) : enemy.yaw,
    steeringStrength: strength,
  });
}
