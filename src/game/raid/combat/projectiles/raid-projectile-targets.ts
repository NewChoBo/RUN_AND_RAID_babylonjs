import type { Hittable } from '../../../combat/combat-target.ts';
import { sweptEllipseContact } from '../../../combat/projectile-contact.ts';
import type { RaidPoint, RaidRunner } from '../../raid-view.ts';
import type { RaidDamageTarget } from '../raid-deployables.ts';
import type { Deployable } from '../../../combat/deployables.ts';

export function raidProjectileTargets(
  runners: readonly RaidRunner[],
  previous: readonly (RaidPoint & { height: number })[],
  height: (runner: RaidRunner) => number,
  deployables: readonly Deployable[],
  objective?: Hittable<RaidDamageTarget>,
) {
  const targets: Hittable<RaidDamageTarget>[] = [];
  for (const runner of runners) {
    if (runner.respawn) continue;
    const old = previous[runner.slot]!;
    targets.push({
      id: runner.slot,
      team: runner.team,
      projectileContact({ from, delta, direction: { dx, dz }, profile }) {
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
        return Number.isFinite(t) &&
          (profile.maxHeight === undefined ||
            old.height + (height(runner) - old.height) * t <= profile.maxHeight)
          ? t
          : null;
      },
      splashPoint: (_from, _tick, t) => ({
        x: old.x + (runner.x - old.x) * t,
        z: old.z + (runner.z - old.z) * t,
      }),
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
