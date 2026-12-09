import { areaHeightReach } from '../combat/combat-ground.ts';
import type { MonsterKind } from './monster-kinds.ts';
import type { CombatMatch } from '../combat/combat-match.ts';
import type { CombatantView } from '../combat/combat-state.ts';
import type { FlowField } from '../terrain/flow-field.ts';

/** What steering needs of a monster's body. */
export interface MonsterBody extends Pick<
  MonsterKind,
  'speed' | 'reach' | 'projectile' | 'standsOff'
> {
  /** How wide it stands, in metres. Absent for a lone monster. */
  readonly bodyRadius?: number;
}

/** The bite the monster in `slot` is winding up or has just released. */
export function monsterAttack(match: Pick<CombatMatch, 'actions'>, slot: number) {
  const actions = match.actions;
  for (let index = actions.length - 1; index >= 0; index--) {
    const cue = actions[index]!;
    if (cue.slot !== slot || cue.skill !== 'basic') continue;
    if (cue.releaseTick === undefined || cue.cancelledAt !== undefined) return;
    return cue;
  }
}

/**
 * Close on the combatant in `prey` and stand still while a bite winds up. `runSpeed` is how far
 * full steering carries a body on this ground, in metres per second. Other monsters in `crowd`
 * push it aside, so a pack spreads around its prey instead of stacking on one point.
 */
export function steerMonster(
  match: CombatMatch,
  slot: number,
  prey: number | { x: number; z: number; floor: number; targetId: string },
  runSpeed: number,
  kind: MonsterBody,
  crowd: readonly Readonly<
    Pick<CombatantView, 'slot' | 'x' | 'z' | 'respawn'> & { bodyRadius?: number }
  >[] = [],
  field?: Pick<FlowField, 'directionAt'>,
) {
  const player = typeof prey === 'number' ? match.combatants[prey] : prey;
  const enemy = match.combatants[slot];
  if (!player || !enemy || enemy.respawn) return;
  let dx = player.x - enemy.x;
  let dz = player.z - enemy.z;
  const gap = Math.hypot(dx, dz);
  const attack = monsterAttack(match, enemy.slot);
  const windingUp = attack && attack.releaseTick! > match.tick;
  // A shooter and a kind that stands off keep their distance; the rest come to biting reach.
  const ranged = !!kind.projectile || !!kind.standsOff;
  const outer = kind.reach * (ranged ? 0.85 : 0.8);
  const canAttack =
    !field ||
    (match.canSeeTarget(slot, typeof prey === 'number' ? prey : prey.targetId) &&
      (ranged || Math.abs(enemy.floor - player.floor) <= areaHeightReach));
  const retreat = canAttack && ranged && gap < kind.reach * 0.45;
  const travel = !canAttack
    ? Infinity
    : retreat
      ? kind.reach * 0.45 - gap
      : Math.max(0, gap - outer);
  let speed =
    ('respawn' in player && player.respawn) || windingUp
      ? 0
      : Math.min(kind.speed, travel * match.tickRate);
  if (gap > 0) {
    dx /= gap;
    dz /= gap;
  } else if (retreat) {
    dz = 1;
  }
  if (retreat) {
    dx = -dx;
    dz = -dz;
  } else if (field && speed > 0) {
    const heading = field.directionAt(enemy.x, enemy.z, canAttack);
    if (heading) {
      dx = heading.dx;
      dz = heading.dz;
    } else {
      speed = 0;
      dx = dz = 0;
    }
  }
  // Each neighbour that overlaps pushes away from itself, harder the deeper it overlaps.
  let pushed = false;
  for (const other of crowd) {
    if (other.slot === slot || other.respawn) continue;
    const ox = enemy.x - other.x;
    const oz = enemy.z - other.z;
    const apart = Math.hypot(ox, oz);
    const own = kind.bodyRadius ?? 0.5;
    const room = own + (other.bodyRadius ?? own);
    if (apart >= room || apart === 0) continue;
    const push = (room - apart) / room;
    dx += (ox / apart) * push * 1.6;
    dz += (oz / apart) * push * 1.6;
    pushed = true;
  }
  // In reach it stands still, unless a neighbour shoves it aside.
  const shoved = pushed && speed === 0 && !windingUp ? kind.speed * 0.4 : 0;
  const strength = Math.max(speed, shoved) / runSpeed;
  match.applyMovement(enemy.slot, {
    side: strength,
    brake: 0,
    yaw: (dx || dz) && !windingUp ? Math.atan2(dx, dz) : enemy.yaw,
    steeringStrength: strength,
  });
}
