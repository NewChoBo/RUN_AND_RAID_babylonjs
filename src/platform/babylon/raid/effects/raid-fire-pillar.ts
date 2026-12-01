import { Color3, MeshBuilder, type Scene, StandardMaterial } from '@babylonjs/core';
import type { RaidPoint } from '#game/raid/raid-view.ts';
import { createFlame } from './raid-ignition.ts';
import { raidLightMaterial } from './raid-light-sprite.ts';

const flameSpots = [
  [0, 0, 8],
  [-0.43, -0.32, 6.8],
  [0.5, -0.23, 5.6],
  [0.24, 0.46, 7.4],
  [-0.5, 0.43, 6.2],
  [0.09, -0.62, 5.4],
] as const;

export function createRaidFirePillar(scene: Scene, material: StandardMaterial) {
  const rim = MeshBuilder.CreateTorus(
    'fire pillar footprint',
    { diameter: 2, thickness: 0.038, tessellation: 56 },
    scene,
  );
  const glow = MeshBuilder.CreateGround('fire pillar ground light', { width: 2, height: 2 }, scene);
  const gold = new StandardMaterial('fire pillar gold rim', scene);
  gold.disableLighting = true;
  gold.emissiveColor = Color3.FromHexString('#ffcb63');
  rim.material = gold;
  glow.material = raidLightMaterial(scene, '#ff832a');
  const flames = flameSpots.map(() => createFlame(scene, 'fire pillar tongue', material));
  const cores = flameSpots.map(() =>
    createFlame(scene, 'fire pillar core', raidLightMaterial(scene, '#ffc366', 'haze')),
  );
  const parts = [rim, glow, ...flames, ...cores];
  for (const mesh of parts) mesh.isPickable = false;
  return {
    hide() {
      for (const mesh of parts) mesh.setEnabled(false);
    },
    draw(center: RaidPoint, radius: number, sinceImpact: number, reducedMotion: boolean) {
      const erupting = sinceImpact >= 0;
      const rise = erupting ? Math.min(1, (sinceImpact + 1) / 5) : 0;
      const fade = erupting ? Math.max(0, 1 - sinceImpact / 28) : 1;
      rim.position.set(center.x, 0.09, center.z);
      rim.scaling.set(radius, 1, radius);
      rim.visibility = 0.68 * fade;
      rim.setEnabled(true);
      glow.position.set(center.x, 0.07, center.z);
      glow.scaling.set(radius, 1, radius);
      glow.visibility = (erupting ? 0.75 : 0.24) * fade;
      glow.setEnabled(true);
      for (const [index, [x, z, height]] of flameSpots.entries()) {
        const flame = flames[index]!;
        const core = cores[index]!;
        flame.setEnabled(erupting);
        core.setEnabled(erupting && !reducedMotion);
        if (!erupting) continue;
        const column = height * (reducedMotion ? 0.72 : rise);
        flame.position.set(center.x + x * radius, column * 0.5, center.z + z * radius);
        flame.scaling.set(2.6 + column * 0.23, column, 1);
        flame.visibility = fade;
        core.position.copyFrom(flame.position);
        core.scaling.set(1.05, column, 1);
        core.visibility = 0.63 * fade;
      }
    },
  };
}
