import { Color3, Mesh, VertexData, type Scene } from '@babylonjs/core';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import { lightSpriteMaterial } from './light-sprite.ts';

const art = { liftMetres: 0.024, diameterMetres: 3.8, spreadTicks: 10, opacity: 0.62 };

/** Each condition gets a sector of the same floor mask, so colors stay distinct. */
function paintSectors(mesh: Mesh, colors: readonly string[]) {
  const positions: number[] = [],
    uvs: number[] = [],
    tints: number[] = [],
    indices: number[] = [];
  const segments = Math.ceil(60 / colors.length);
  const turn = (2 * Math.PI) / colors.length;
  const split = colors.length > 1;
  for (const [sector, hex] of colors.entries()) {
    const { r, g, b } = Color3.FromHexString(hex);
    const center = positions.length / 3;
    positions.push(0, 0, 0);
    uvs.push(0.5, 0.5);
    tints.push(r, g, b, split ? 0.72 : 1);
    for (let i = 0; i <= segments; i++) {
      const angle = turn * (sector + i / segments) + Math.PI / 2;
      const x = 0.5 * Math.cos(angle),
        z = 0.5 * Math.sin(angle);
      positions.push(x, 0, z);
      uvs.push(x + 0.5, z + 0.5);
      const edge = split && (i === 0 || i === segments);
      tints.push(r, g, b, edge ? 0.12 : 1);
      if (i) indices.push(center, center + i, center + i + 1);
    }
  }
  const data = new VertexData();
  data.positions = positions;
  data.uvs = uvs;
  data.colors = tints;
  data.indices = indices;
  data.applyToMesh(mesh);
}

export function createStatusGround(scene: Scene) {
  const mesh = new Mesh('runner status glow', scene);
  mesh.material = lightSpriteMaterial(scene, '#ffffff', 'status-spread');
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  mesh.visibility = art.opacity;
  // Shaped and hidden from the start, so the stage compiles its shader while the match loads.
  paintSectors(mesh, ['#ffffff']);
  mesh.setEnabled(false);
  let previous = '';
  let startedAt: number | undefined;
  return {
    draw(point: CombatPoint, colors: readonly string[], now: number, still: boolean, floor = 0) {
      const key = colors.join();
      if (key !== previous) paintSectors(mesh, colors);
      if (key !== previous || startedAt === undefined || now < startedAt) startedAt = now;
      previous = key;

      const age = still ? 1 : Math.min(1, (now - startedAt) / art.spreadTicks);
      const diameter = art.diameterMetres * (1 - 0.56 * (1 - age) ** 2);
      mesh.position.set(point.x, floor + art.liftMetres, point.z);
      mesh.scaling.set(diameter, 1, diameter);
      mesh.setEnabled(true);
    },
    hide() {
      mesh.setEnabled(false);
      startedAt = undefined;
    },
  };
}
