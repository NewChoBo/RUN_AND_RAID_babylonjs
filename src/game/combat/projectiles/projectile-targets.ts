import type { Hittable } from '../combat-target.ts';
import { sweptEllipseContact } from './projectile-contact.ts';
import type { CombatPoint, CombatantView, DamageTarget } from '../combat-state.ts';
import { deployablePoint, type Deployable } from '../deployables.ts';
import { boxContact } from '../../terrain/box-collision.ts';
import { areaHeightReach, shotHeight } from '../combat-ground.ts';

/**
 * Whether a shot flying `shot` high reaches feet standing `feet` high: no further below the ground
 * it left than an area reaches, and no higher above it than the shot's `maxHeight`.
 */
function shotReaches(feet: number, shot: number, maxHeight = areaHeightReach) {
  const rise = feet - (shot - shotHeight);
  return rise >= -areaHeightReach && rise <= maxHeight;
}

/**
 * The bodies a shot can strike this tick. `levels`: the ground has height, so a shot flying at its
 * own height reaches only bodies near the ground it left (`shotReaches`), not those on a ledge above
 * or below. On flat ground a shot reaches a body jumping no higher than its `maxHeight`.
 */
export function projectileTargets(
  combatants: readonly CombatantView[],
  previous: readonly (CombatPoint & { height: number; floor: number })[],
  height: (combatant: CombatantView) => number,
  deployables: readonly Deployable[],
  objective?: Hittable<DamageTarget>,
  levels = false,
  projectileBody?: (combatant: CombatantView) => { height: number; radius: number } | undefined,
) {
  const targets: Hittable<DamageTarget>[] = [];
  for (const combatant of combatants) {
    if (combatant.respawn) continue;
    const old = previous[combatant.slot]!;
    const reaches = (t: number, maxHeight: number | undefined, shot: number | undefined) => {
      const lift = old.height + (height(combatant) - old.height) * t;
      if (levels && shot !== undefined)
        return shotReaches(old.floor + (combatant.floor - old.floor) * t + lift, shot, maxHeight);
      return maxHeight === undefined || lift <= maxHeight;
    };
    targets.push({
      id: combatant.slot,
      team: combatant.team,
      projectileContact({ from, delta, direction: { dx, dz }, profile, height: shot, endHeight }) {
        const x = from.x - old.x;
        const z = from.z - old.z;
        const vx = delta.x - (combatant.x - old.x);
        const vz = delta.z - (combatant.z - old.z);
        // Clip this tick to the interval where an aimed shot is between feet and head.
        let start = 0,
          end = 1;
        const body = endHeight === undefined ? undefined : projectileBody?.(combatant);
        if (shot !== undefined && endHeight !== undefined) {
          const above = shot - old.floor - old.height;
          const change = endHeight - combatant.floor - height(combatant) - above;
          const head = body?.height ?? 1.8;
          if (change === 0) {
            if (above < 0 || above > head) return null;
          } else {
            const a = -above / change,
              b = (head - above) / change;
            start = Math.max(0, Math.min(a, b));
            end = Math.min(1, Math.max(a, b));
            if (start > end) return null;
          }
        }
        const sx = x + vx * start,
          sz = z + vz * start;
        const t = sweptEllipseContact(
          sx * dz - sz * dx,
          sx * dx + sz * dz,
          (vx * dz - vz * dx) * (end - start),
          (vx * dx + vz * dz) * (end - start),
          Math.max(body?.radius ?? 0, profile.halfWidth),
          Math.max(body?.radius ?? 0, profile.halfDepth),
        );
        if (!Number.isFinite(t)) return null;
        if (endHeight !== undefined) return start + (end - start) * t;
        return reaches(t, profile.maxHeight, shot) ? t : null;
      },
      splashPoint: (_from, _tick, t, shot) =>
        levels && !reaches(t, undefined, shot)
          ? null
          : { x: old.x + (combatant.x - old.x) * t, z: old.z + (combatant.z - old.z) * t },
    });
  }
  for (const deployable of deployables) {
    targets.push({
      id: deployable.targetId,
      team: deployable.vitals.team,
      projectileContact({ from, to, height, endHeight, direction: { dx, dz }, travel, profile }) {
        if (deployable.box) {
          const y = height ?? deployable.box.bottom + shotHeight;
          let nearest: number | null = null;
          for (const box of deployable.hitBoxes ?? [deployable.box]) {
            const t = boxContact(
              { ...from, y },
              to.x - from.x,
              (endHeight ?? y) - y,
              to.z - from.z,
              box,
            );
            if (t !== null && (nearest === null || t < nearest)) nearest = t;
          }
          return nearest;
        }
        const x = from.x - deployable.x;
        const z = from.z - deployable.z;
        const radius = deployable.vitals.contactRadius;
        const t = sweptEllipseContact(
          x * dz - z * dx,
          x * dx + z * dz,
          0,
          travel,
          Math.max(radius, profile.halfWidth),
          Math.max(radius, profile.halfDepth),
        );
        return Number.isFinite(t) ? t : null;
      },
      splashPoint: (from) => deployablePoint(deployable, from),
    });
  }
  return {
    // Equal-time contacts put the objective first. Splash applies to it after the other bodies.
    contact: objective ? [objective, ...targets] : targets,
    splash: objective ? [...targets, objective] : targets,
  };
}
