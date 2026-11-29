import { arenaTexture } from '../../../../content/raid/catalogs/texture-url.ts';
import {
  Mesh,
  Texture,
  VertexBuffer,
  VertexData,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import { raidMaterial } from '../effects/raid-material.ts';

// Cross sections from the tied end to the frayed tip, in staff coordinates.
const staffSections = [
  [0.04, 0.075, 0],
  [0.17, 0.16, -0.025],
  [0.31, 0.15, -0.055],
  [0.48, 0.11, -0.09],
  [0.62, 0.075, -0.06],
  [0.76, 0.012, -0.13],
] as const;

const bannerSections = [
  [0.025, 0.57, -0.27],
  [0.23, 0.61, -0.3],
  [0.48, 0.68, -0.39],
  [0.64, 0.41, -0.33],
  [0.79, 0.59, -0.43],
  [1.02, 0.19, -0.28],
] as const;

export function createRaidWagonStreamer(
  scene: Scene,
  pole: TransformNode,
  knotY: number,
  style: 'staff' | 'banner' = 'staff',
) {
  const banner = style === 'banner';
  const sections = banner ? bannerSections : staffSections;
  const name = banner ? 'wagon red banner' : 'commander staff cloth';
  const mesh = new Mesh(name, scene);
  mesh.parent = pole;
  mesh.isPickable = false;
  const fabric = raidMaterial(scene, name, banner ? '#ffffff' : '#be9455');
  if (banner) {
    const paint = new Texture(arenaTexture('wagon-banner.webp'), scene);
    paint.wrapU = paint.wrapV = Texture.CLAMP_ADDRESSMODE;
    fabric.diffuseTexture = paint;
  }
  fabric.backFaceCulling = false;
  fabric.twoSidedLighting = true;
  mesh.material = fabric;
  const positions = new Float32Array(sections.length * 6);
  const normals = new Float32Array(positions.length);
  const indices: number[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  function shape(phase: number) {
    for (const [i, [x, height, droop]] of sections.entries()) {
      const t = i / (sections.length - 1);
      const wave = Math.sin(phase - 4.5 * t) * 0.095 * t;
      const ripple = Math.sin(phase - 6 * t + 0.6) * 0.085 * t;
      const y = knotY + droop + wave;
      const z = -0.02 - 0.42 * t + ripple;
      positions.set([x, y + height / 2, z, x + 0.04 * t, y - height / 2, z - 0.045 * t], i * 6);
    }
    VertexData.ComputeNormals(positions, indices, normals);
  }
  shape(0);
  const data = new VertexData();
  const uvs = sections.flatMap((_, i) => {
    const t = i / (sections.length - 1);
    return [t, 1, t, 0];
  });
  Object.assign(data, { positions, indices, normals, uvs });
  data.applyToMesh(mesh, true);
  let previous = 0;
  return (tick: number, reducedMotion: boolean) => {
    const phase = reducedMotion ? 0 : tick * 0.17;
    if (phase === previous) return;
    previous = phase;
    shape(phase);
    mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
    mesh.updateVerticesData(VertexBuffer.NormalKind, normals);
  };
}
