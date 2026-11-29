import { MeshBuilder, type Mesh } from '@babylonjs/core';
import { JET_CAPACITY } from '../../../../game/raid/movement/air-movement.ts';
import { raidMaterial } from '../effects/raid-material.ts';

export function createRaidJetFuel(
  healthBar: Mesh,
  barSize: Readonly<{ width: number; height: number }>,
) {
  const scene = healthBar.getScene();
  const height = 0.07;
  const border = 0.012;
  const innerWidth = barSize.width - 2 * border;
  const offset = (barSize.height + height) / 2 + 0.04;
  const track = MeshBuilder.CreatePlane(
    'Hof jet fuel track',
    { width: barSize.width, height },
    scene,
  );
  track.parent = healthBar;
  track.position.y = offset;
  const trackInk = raidMaterial(scene, track.name, '#262626', 1);
  track.material = trackInk;
  track.isPickable = false;
  const fill = MeshBuilder.CreatePlane(
    'Hof jet fuel fill',
    { width: innerWidth, height: height - 2 * border },
    scene,
  );
  fill.parent = track;
  fill.position.z = -0.004;
  const fillInk = raidMaterial(scene, fill.name, '#ffffff', 1);
  fill.material = fillInk;
  fill.isPickable = false;
  for (const ink of [trackInk, fillInk]) {
    ink.disableLighting = true;
    ink.backFaceCulling = false;
  }
  track.setEnabled(false);
  return {
    offset,
    draw(fuel?: number) {
      track.setEnabled(fuel !== undefined);
      if (fuel === undefined) return;
      const fraction = Math.min(1, Math.max(0, fuel / JET_CAPACITY));
      fill.setEnabled(fraction > 0);
      fill.scaling.x = fraction;
      fill.position.x = ((fraction - 1) * innerWidth) / 2;
    },
  };
}
