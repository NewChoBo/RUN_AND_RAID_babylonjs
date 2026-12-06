import { Vector3, type Scene, type StandardMaterial } from '@babylonjs/core';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { sampleArrowRain } from '#presentation/combat/effects/motion/arrow-rain-pattern.ts';
import { createDescendingArrows } from './descending-arrows.ts';

/** The rain is sampled from match time independently of damage pulses. */
export function createArrowRain(scene: Scene, ink: StandardMaterial, glow: StandardMaterial) {
  const arrows = createDescendingArrows(scene, ink, glow, {
    name: 'falling arrow',
    wakeSamples: 1,
  });
  const from = new Vector3();
  const end = new Vector3();

  return {
    hide: arrows.end,
    draw(
      center: Readonly<{ x: number; z: number }>,
      radius: number,
      age: number,
      duration: number,
      castId: number,
      reducedMotion = false,
      tickRate = authoredCombatHz,
      groundAt?: (x: number, z: number) => number,
    ) {
      for (const drop of sampleArrowRain(radius, age, duration, castId, reducedMotion, tickRate)) {
        const floor = groundAt?.(center.x + drop.end.x, center.z + drop.end.z) ?? 0;
        from.set(center.x + drop.from.x, floor + drop.from.y, center.z + drop.from.z);
        end.set(center.x + drop.end.x, floor + drop.end.y, center.z + drop.end.z);
        arrows.draw(drop.age, from, end, drop, reducedMotion, end, floor);
      }
      arrows.end();
    },
  };
}
