import type { Hittable } from '../combat-target.ts';
import { sweptEllipseContact } from './projectile-contact.ts';
import type { CombatPoint, CombatantView, DamageTarget } from '../combat-state.ts';
import type { Deployable } from '../deployables.ts';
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
  runners: readonly CombatantView[],
  previous: readonly (CombatPoint & { height: number; floor: number })[],
  height: (runner: CombatantView) => number,
  deployables: readonly Deployable[],
  objective?: Hittable<DamageTarget>,
  levels = false,
) {
  const targets: Hittable<DamageTarget>[] = [];
  for (const runner of runners) {
    if (runner.respawn) continue;
    const old = previous[runner.slot]!;
    const reaches = (t: number, maxHeight: number | undefined, shot: number | undefined) => {
      const lift = old.height + (height(runner) - old.height) * t;
      if (levels && shot !== undefined)
        return shotReaches(old.floor + (runner.floor - old.floor) * t + lift, shot, maxHeight);
      return maxHeight === undefined || lift <= maxHeight;
    };
    targets.push({
      id: runner.slot,
      team: runner.team,
      projectileContact({ from, delta, direction: { dx, dz }, profile, height: shot }) {
        const x = from.x - old.x;
        const z = from.z - old.z;
        const vx = delta.x - (runner.x - old.x);
        const vz = delta.z - (runner.z - old.z);
        const t = sweptEllipseContact(
          x * dz - z * dx,
          x * dx + z * dz,
          vx * dz - vz * dx,
          vx * dx + vz * dz,
          profile.halfWidth,
          profile.halfDepth,
        );
        return Number.isFinite(t) && reaches(t, profile.maxHeight, shot) ? t : null;
      },
      splashPoint: (_from, _tick, t, shot) =>
        levels && !reaches(t, undefined, shot)
          ? null
          : { x: old.x + (runner.x - old.x) * t, z: old.z + (runner.z - old.z) * t },
    });
  }
  for (const deployable of deployables) {
    targets.push({
      id: deployable.targetId,
      team: deployable.vitals.team,
      projectileContact({ from, direction: { dx, dz }, travel, profile }) {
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
      splashPoint: () => deployable,
    });
  }
  return {
    // Equal-time contacts put the objective first. Splash applies to it after the other bodies.
    contact: objective ? [objective, ...targets] : targets,
    splash: objective ? [...targets, objective] : targets,
  };
}
