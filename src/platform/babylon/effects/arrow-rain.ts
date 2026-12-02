import { Vector3, type Scene, type StandardMaterial } from '@babylonjs/core';
import { createDescendingArrows } from './descending-arrows.ts';

const dropCount = 72;
const slope = Math.tan(0.22);

function rainPattern(seed: number) {
  let state = seed >>> 0;
  function sample() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  }
  return Array.from({ length: dropCount }, (_, index) => {
    const bearing = sample() * Math.PI * 2;
    const radius = Math.sqrt(sample()) * 0.97;
    return {
      x: Math.cos(bearing) * radius,
      z: Math.sin(bearing) * radius,
      landing: (index + 1.4 * sample()) / (dropCount + 1),
      flight: 6 + 4 * sample(),
      height: 4.6 + 2.4 * sample(),
      linger: 2 + 3 * sample(),
    };
  });
}

const patterns = Array.from({ length: 12 }, (_, index) => rainPattern(index + 1));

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
    ) {
      const pattern = patterns[castId % patterns.length]!;
      for (let i = 0; i < pattern.length; i++) {
        if (reducedMotion && i % 2 === 1) continue;
        const drop = pattern[i]!;
        const sinceLanding = age - (1 + drop.landing * Math.max(0, duration - 2));
        if (sinceLanding < -drop.flight || sinceLanding >= drop.linger) continue;
        const x = center.x + drop.x * radius;
        const z = center.z + drop.z * radius;
        from.set(x, 0.06 + drop.height, z - drop.height * slope);
        end.set(x, 0.06, z);
        arrows.draw(sinceLanding + drop.flight, from, end, drop, reducedMotion);
      }
      arrows.end();
    },
  };
}
