import type { CombatDash, CombatPoint, CombatTarget, Skill } from '../combat-state.ts';
import type { HeroCombat } from '../../heroes/hero-definition.ts';
import type { DashPathAttack } from '../attack-rule.ts';
import { secondsToTicks } from '../../session/tick-time.ts';

interface SweptBody {
  readonly id: CombatTarget;
  segmentContact(
    from: CombatPoint,
    to: CombatPoint,
    tick: number,
    padding: number,
    previousTick: number,
  ): number | null;
}

// Closest approach in the moving target's frame, including both endpoints of this tick.
export function strikeAlongDash(
  combat: HeroCombat,
  skill: Skill,
  attack: DashPathAttack,
  struck: NonNullable<CombatDash['struck']>,
  previous: readonly (CombatPoint & { height: number })[],
  targets: readonly CombatTarget[],
  body?: SweptBody,
) {
  const caster = combat.self;
  const start = previous[caster.slot]!;
  const tick = combat.tick();
  const interval = attack.repeatSeconds
    ? secondsToTicks(attack.repeatSeconds, combat.tickRate)
    : Infinity;
  for (const id of targets) {
    const contact = struck.find(({ target }) => id === target);
    if (contact && tick - contact.tick < interval) continue;
    if (body && id === body.id) {
      if (body.segmentContact(start, caster, tick, attack.halfWidth, tick - 1) === null) continue;
    } else {
      if (typeof id !== 'number') continue;
      const target = combat.position(id);
      if (!target) continue;
      const old = previous[id]!;
      const x = start.x - old.x,
        z = start.z - old.z;
      const dx = caster.x - target.x - x,
        dz = caster.z - target.z - z;
      const length2 = dx * dx + dz * dz;
      const fraction = length2 ? Math.max(0, Math.min(1, -(x * dx + z * dz) / length2)) : 0;
      if (Math.hypot(x + dx * fraction, z + dz * fraction) > attack.halfWidth) continue;
      if (attack.maxHeightDifference !== undefined && 'jumping' in target) {
        const before = start.height - old.height;
        const after = combat.height(caster) - combat.height(target);
        if (Math.abs(before + (after - before) * fraction) > attack.maxHeightDifference) continue;
      }
    }
    if (contact) contact.tick = tick;
    else struck.push({ target: id, tick });
    combat.strike(id, attack.hit, skill);
  }
}
