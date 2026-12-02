import type { InstancedMesh, Material, Mesh, Scene } from '@babylonjs/core';
import { createArrow } from './arrow.ts';

const dropCount = 72;
const lean = 0.22;
const slope = Math.tan(lean);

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
      fall: 6 + 4 * sample(),
      height: 4.6 + 2.4 * sample(),
      linger: 2 + 3 * sample(),
    };
  });
}

const patterns = Array.from({ length: 12 }, (_, index) => rainPattern(index + 1));

/** The rain is sampled from match time independently of damage pulses. */
export function createArrowRain(scene: Scene, material: Material) {
  let source: Mesh | undefined;
  const meshes: InstancedMesh[] = [];

  function hideFrom(index: number) {
    for (let i = index; i < meshes.length; i++) meshes[i]!.setEnabled(false);
  }

  return {
    hide: () => hideFrom(0),
    draw(
      center: Readonly<{ x: number; z: number }>,
      radius: number,
      age: number,
      duration: number,
      castId: number,
      reducedMotion = false,
    ) {
      const pattern = patterns[castId % patterns.length]!;
      let active = 0;
      for (let i = 0; i < pattern.length; i++) {
        if (reducedMotion && i % 2 === 1) continue;
        const drop = pattern[i]!;
        const sinceLanding = age - (1 + drop.landing * Math.max(0, duration - 2));
        if (sinceLanding < -drop.fall || sinceLanding >= drop.linger) continue;
        if (!source) {
          source = createArrow(scene);
          source.material = material;
        }
        let mesh = meshes[active];
        if (!mesh) {
          mesh = source.createInstance('falling arrow');
          mesh.rotation.x = -lean;
          mesh.isPickable = false;
          meshes.push(mesh);
        }
        active++;
        const progress = 1 + Math.min(0, sinceLanding) / drop.fall;
        const height = drop.height * (1 - progress ** 2);
        mesh.position.set(
          center.x + drop.x * radius,
          0.06 + height,
          center.z + drop.z * radius - height * slope,
        );
        mesh.setEnabled(true);
      }
      hideFrom(active);
    },
  };
}
