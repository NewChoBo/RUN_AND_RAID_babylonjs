import type { CombatView } from '#game/combat/combat-match.ts';
import { TransformNode, Vector3, type Scene } from '@babylonjs/core';
import { rollingShot } from '#game/heroes/longshot/tuning.ts';
import type { AirArrow } from '#game/heroes/hero-definition.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import {
  flatFxGround,
  type FxGround,
  fixedGroundPoint,
} from '#presentation/combat/effects/effect-space.ts';
import {
  airArrowPath,
  sampleAirVolleyArrow,
} from '#presentation/combat/effects/motion/air-volley.ts';
import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import { createDescendingArrows } from '../../descending-arrows.ts';
import { createFlightLights } from '../../flight-lights.ts';
import { lightSpriteMaterial } from '../../light-sprite.ts';
import { longshotArrowPalette } from './arrow-palette.ts';

const volley = longshotFx.skills.e.airVolley;
const vector = ({ x, y, z }: Vec3) => new Vector3(x, y, z);

export function createAirArrows(
  scene: Scene,
  groundPointAfter: (
    point: CombatPoint,
    ticks: number,
    tickRate?: number,
  ) => CombatPoint = fixedGroundPoint,
  groundAt: FxGround = flatFxGround,
) {
  const { skill, wake } = longshotArrowPalette(scene);
  const flight = rollingShot.arrowFlightTicks;
  const linger = rollingShot.plantedArrowTicks;
  const timing = { flight, linger };
  const arrows = createDescendingArrows(scene, skill, wake);
  const beams = createFlightLights(scene, 'rolling shot beam');
  const splashes = createFlightLights(scene, 'rolling shot splash');
  const beamInk = lightSpriteMaterial(scene, volley.beam.color, volley.beam.pattern);
  const splayInk = lightSpriteMaterial(scene, volley.splay.color, volley.splay.pattern);
  const glowInk = lightSpriteMaterial(scene, volley.glow.color, volley.glow.pattern);
  const launch = new WeakMap<AirArrow, Vec3>();
  return (
    view: CombatView,
    subtick: number,
    groundTick = view.tick + subtick,
    reducedMotion = false,
  ) => {
    for (const r of view.combatants) {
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
          const point =
            bow instanceof TransformNode
              ? bow.computeWorldMatrix(true).getTranslation()
              : undefined;
          from = point
            ? { x: point.x, y: point.y, z: point.z }
            : { x: shot.x, y: groundAt(shot.x, shot.z) + shot.height, z: shot.z };
          launch.set(shot, from);
        }
        const path = airArrowPath(
          shot,
          age,
          groundTick,
          groundPointAfter,
          r.tickRate,
          from,
          groundAt,
        );
        arrows.draw(
          age,
          vector(path.from),
          vector(path.end),
          timing,
          reducedMotion,
          vector(path.impact),
          groundAt(path.end.x, path.end.z),
        );
        const sample = sampleAirVolleyArrow(volley, age, path, reducedMotion);
        if (!sample) continue;
        for (const light of sample.beam)
          beams.draw(light.x, light.y, light.z, light.width, light.opacity, beamInk, {
            height: light.height,
          });
        if (sample.glow)
          splashes.draw(
            sample.glow.x,
            sample.glow.y,
            sample.glow.z,
            sample.glow.width,
            sample.glow.opacity,
            glowInk,
            {
              height: sample.glow.width * 0.45,
            },
          );
        for (const blade of sample.blades)
          splashes.draw(blade.x, blade.y, blade.z, blade.width, blade.opacity, splayInk, {
            height: blade.height,
            rotation: blade.rotation,
          });
      }
    }
    arrows.end();
    beams.end();
    splashes.end();
  };
}
