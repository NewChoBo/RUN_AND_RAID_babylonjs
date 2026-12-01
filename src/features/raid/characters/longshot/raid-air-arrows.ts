import { Quaternion, TransformNode, Vector3, type Mesh, type Scene } from '@babylonjs/core';
import { rollingShot } from '#game/raid/characters/longshot/tuning.ts';
import type { AirArrow } from '#game/raid/heroes/hero-definition.ts';
import type { RaidView } from '#game/raid/raid-view.ts';
import { raidGroundPointAfter } from '#game/raid/movement/runner-motion.ts';
import { createRaidArrow } from '../../../../platform/babylon/raid/effects/raid-arrow.ts';
import { raidMaterial } from '../../../../platform/babylon/raid/effects/raid-material.ts';
import { createFlightLights } from '../../../../platform/babylon/raid/effects/raid-flight-lights.ts';
import { raidLightMaterial } from '../../../../platform/babylon/raid/effects/raid-light-sprite.ts';

export function createAirArrows(scene: Scene) {
  const ink = raidMaterial(scene, 'Longshot falling arrow', '#c9ff91', 0.8);
  const wake = createFlightLights(scene, 'Longshot descending arrow wake');
  const launch = new WeakMap<AirArrow, Vector3>();
  const arrows: Mesh[] = [];
  const down = Vector3.Down();
  let source: Mesh | undefined;
  return (
    view: RaidView,
    subtick: number,
    roadTick = view.tick + subtick,
    reducedMotion = false,
  ) => {
    let count = 0;
    for (const r of view.runners) {
      for (const shot of r.heroView.airArrows ?? []) {
        const age = view.tick + subtick - shot.tick;
        const flight = rollingShot.arrowFlightTicks;
        const planted = age - flight;
        if (age < 0 || planted >= rollingShot.plantedArrowTicks) continue;
        let from = launch.get(shot);
        if (!from) {
          // Sample the animated bow once. A late frame can still draw from the simulation sample.
          const bow =
            age < 1 &&
            scene
              .getTransformNodeByName(r.hero + ' facing')
              ?.getDescendants(false, (n) => n.name === 'Bowbone')[0];
          from =
            bow instanceof TransformNode
              ? bow.computeWorldMatrix(true).getTranslation()
              : new Vector3(shot.x, shot.height, shot.z);
          launch.set(shot, from);
        }
        source ??= createRaidArrow(scene);
        const arrow = (arrows[count] ??= source.clone('Longshot descending arrow'));
        count++;
        arrow.setEnabled(true);
        arrow.material = ink;
        const ground = raidGroundPointAfter(
          shot,
          Math.max(0, roadTick - shot.tick) + Math.max(0, flight - age),
        );
        const end = new Vector3(ground.x, 0.06, ground.z);
        const progress = Math.min(1, age / flight);
        Vector3.LerpToRef(from, end, progress, arrow.position);
        arrow.visibility = planted < 0 ? 1 : 1 - planted / rollingShot.plantedArrowTicks;
        const impact = raidGroundPointAfter(shot, flight);
        Quaternion.FromUnitVectorsToRef(
          down,
          new Vector3(impact.x - from.x, 0.06 - from.y, impact.z - from.z).normalize(),
          (arrow.rotationQuaternion ??= Quaternion.Identity()),
        );
        if (planted < 0 && !reducedMotion) {
          for (let i = 1; i <= 3; i++) {
            if (progress < i * 0.16) break;
            const point = Vector3.Lerp(from, end, progress - i * 0.16);
            wake.draw(
              point.x,
              point.y,
              point.z,
              0.55 - i * 0.08,
              0.65 / i,
              raidLightMaterial(scene, '#76eb42'),
            );
          }
        } else if (planted >= 0 && planted < 5 && !reducedMotion) {
          wake.draw(
            end.x,
            0.22,
            end.z,
            0.85 + planted * 0.13,
            0.8 * (1 - planted / 5),
            raidLightMaterial(scene, '#76eb42'),
          );
        }
      }
    }
    for (let i = count; i < arrows.length; i++) arrows[i]!.setEnabled(false);
    wake.end();
  };
}
