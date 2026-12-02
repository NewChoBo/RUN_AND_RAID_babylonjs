import type { CombatView } from '#game/combat/combat-match.ts';
import { TransformNode, Vector3, type Scene } from '@babylonjs/core';
import { rollingShot } from '#game/heroes/longshot/tuning.ts';
import type { AirArrow } from '#game/heroes/hero-definition.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import { fixedGroundPoint } from '../../../../../../presentation/combat/effect-space.ts';
import { createDescendingArrows } from '../../descending-arrows.ts';
import { longshotArrowPalette } from './arrow-palette.ts';

export function createAirArrows(
  scene: Scene,
  groundPointAfter: (point: CombatPoint, ticks: number) => CombatPoint = fixedGroundPoint,
) {
  const { skill, wake } = longshotArrowPalette(scene);
  const flight = rollingShot.arrowFlightTicks;
  const linger = rollingShot.plantedArrowTicks;
  const timing = { flight, linger };
  const arrows = createDescendingArrows(scene, skill, wake);
  const launch = new WeakMap<AirArrow, Vector3>();
  return (
    view: CombatView,
    subtick: number,
    roadTick = view.tick + subtick,
    reducedMotion = false,
  ) => {
    for (const r of view.runners) {
      for (const shot of r.heroView.airArrows ?? []) {
        const age = view.tick + subtick - shot.tick;
        if (age < 0 || age - flight >= linger) continue;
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
        const ground = groundPointAfter(
          shot,
          Math.max(0, roadTick - shot.tick) + Math.max(0, flight - age),
        );
        const end = new Vector3(ground.x, 0.06, ground.z);
        const impact = groundPointAfter(shot, flight);
        arrows.draw(age, from, end, timing, reducedMotion, new Vector3(impact.x, 0.06, impact.z));
      }
    }
    arrows.end();
  };
}
