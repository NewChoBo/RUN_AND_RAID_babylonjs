import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { fadeOut } from '@run-and-raid/engine-core/runtime/envelope.ts';
import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import { rollingShot } from '#game/heroes/longshot/tuning.ts';
import { arrowDraws } from '../arrow-draws.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { lightSprite } from '../draw-kit.ts';
import { fixedGroundPoint, flatFxGround } from '../effect-space.ts';
import { airArrowPath, sampleAirVolleyArrow } from './air-volley.ts';

const volley = longshotFx.skills.e.airVolley;
const colors = longshotFx.arrowColors;
/** How many lights trail an arrow as it falls, each this far behind the last in its flight. */
const wakeLights = 3;
const wakeStep = 0.16;

/** The position of a sample, without its other fields. */
const spot = ({ x, y, z }: Vec3): Vec3 => ({ x, y, z });
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

/**
 * Arrows shot into the air that fall on the road, as draws every driver shows the same. Each
 * falls from where it was shot to where the road carries its landing, trailing light, with a
 * beam back to the bow; it lands with a splash of blades and a glow, stays planted and fades.
 */
export function airArrowDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, reducedMotion } = scene;
  const groundAt = scene.groundAt ?? flatFxGround;
  const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
  const now = view.tick + subtick;
  const groundTick = scene.groundTick ?? now;
  const { arrowFlightTicks: flight, plantedArrowTicks: linger } = rollingShot;
  const draws: Draw[] = [];
  for (const combatant of view.combatants)
    for (const shot of combatant.heroView.airArrows ?? []) {
      const age = now - shot.tick;
      const planted = age - flight;
      if (age < 0 || planted >= linger) continue;
      const path = airArrowPath(
        shot,
        age,
        groundTick,
        groundPointAfter,
        combatant.tickRate,
        undefined,
        groundAt,
      );
      const { from, end, impact } = path;
      const progress = Math.min(1, age / flight);
      draws.push(
        ...arrowDraws(
          lerp(from, end, progress),
          { x: impact.x - from.x, y: impact.y - from.y, z: impact.z - from.z },
          colors.arrow,
          planted < 0 ? 1 : fadeOut(planted / linger),
        ),
      );
      if (!reducedMotion) {
        const wake = { color: colors.trail, pattern: 'halo' } as const;
        if (planted < 0)
          for (let index = 1; index <= wakeLights && progress >= index * wakeStep; index++)
            draws.push(
              ...lightSprite(
                lerp(from, end, progress - index * wakeStep),
                0.55 - index * 0.08,
                0.65 / index,
                wake,
              ),
            );
        else if (planted < 5)
          draws.push(
            ...lightSprite(
              { x: end.x, y: groundAt(end.x, end.z) + 0.22, z: end.z },
              0.85 + planted * 0.13,
              0.8 * (1 - planted / 5),
              wake,
            ),
          );
      }
      const sample = sampleAirVolleyArrow(volley, age, path, reducedMotion);
      if (!sample) continue;
      for (const light of sample.beam)
        draws.push(
          ...lightSprite(spot(light), light.width, light.opacity, sample.beamInk, {
            height: light.height,
          }),
        );
      if (sample.glow)
        draws.push(
          ...lightSprite(
            spot(sample.glow),
            sample.glow.width,
            sample.glow.opacity,
            sample.glowInk,
            {
              height: sample.glow.width * 0.45,
            },
          ),
        );
      for (const blade of sample.blades)
        draws.push(
          ...lightSprite(spot(blade), blade.width, blade.opacity, sample.splayInk, {
            height: blade.height,
            rotation: blade.rotation,
          }),
        );
    }
  return draws;
}
