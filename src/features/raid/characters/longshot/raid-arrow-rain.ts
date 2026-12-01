import type { Scene, Material } from '@babylonjs/core';
import { createRaidArrow } from '../../../../platform/babylon/raid/effects/raid-arrow.ts';
import type { RaidPoint } from '#game/raid/raid-view.ts';

/** Reuse one arrow mesh across the whole road-fixed footprint for every volley. */
export function createRaidArrowRain(scene: Scene) {
  const arrow = createRaidArrow(scene);
  const drops = Array.from({ length: 24 }, (_, i) => {
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const distance = Math.sqrt((i + 0.5) / 24) * 0.97;
    const mesh = arrow.createInstance('falling arrow');
    mesh.rotation.x = -0.22;
    mesh.scaling.set(1.35, 1.2, 1.35);
    mesh.isPickable = false;
    return { mesh, x: Math.cos(a) * distance, z: Math.sin(a) * distance };
  });
  function hide() {
    for (const { mesh } of drops) mesh.setEnabled(false);
  }
  hide();
  return {
    hide,
    draw(
      center: Readonly<RaidPoint>,
      radius: number,
      age: number,
      interval: number,
      lastHit: number,
      material: Material,
    ) {
      arrow.material = material;
      for (const [i, drop] of drops.entries()) {
        // Stagger landings by two ticks around each authority pulse. Every tip lands inside the circle.
        const delay = (i % 5) / 2;
        const local = age - delay;
        const nextLanding = Math.max(0, Math.ceil((local - 2) / interval)) * interval;
        const remaining = nextLanding - local;
        const falling = remaining > 0;
        const visible = nextLanding <= lastHit && remaining <= 7;
        drop.mesh.setEnabled(visible);
        if (!visible) continue;
        const height = falling ? (remaining / 7) ** 2 * 4 : 0;
        drop.mesh.position.set(
          center.x + drop.x * radius,
          0.09 + height,
          center.z + drop.z * radius - height * 0.22,
        );
      }
    },
  };
}
