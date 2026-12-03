import type { CombatPoint, CombatTarget, Skill } from './combat-state.ts';
import type { HeroCombat } from '../heroes/hero-definition.ts';
import type { DashPathAttack } from './attack-rule.ts';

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
  struck: CombatTarget[],
  previous: readonly (CombatPoint & { height: number })[],
  targets: readonly CombatTarget[],
  body?: SweptBody,
) {
  const caster = combat.self;
  const start = previous[caster.slot]!;
  for (const id of targets) {
    if (struck.includes(id)) continue;
    if (body && id === body.id) {
      if (
        body.segmentContact(start, caster, combat.tick(), attack.halfWidth, combat.tick() - 1) ===
        null
      )
        continue;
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
    struck.push(id);
    combat.strike(id, attack.hit, skill);
  }
}
