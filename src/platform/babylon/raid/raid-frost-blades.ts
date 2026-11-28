import {
  Color3,
  Color4,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  Vector3,
  type Scene,
} from '@babylonjs/core';
import { iceBlades } from '../../../game/raid/heroes/froze.ts';

// A low, faceted sword with a swept point, a crossguard and a short grip.
function swordShape() {
  const stations = [
    [1.5, -0.34, 0.015, 0.01],
    [0.83, -0.12, 0.25, 0.12],
    [-0.59, 0, 0.17, 0.13],
    [-0.69, 0, 0.43, 0.095],
    [-0.81, 0, 0.09, 0.085],
    [-1.15, 0, 0.075, 0.075],
    [-1.24, 0, 0.13, 0.08],
    [-1.32, 0, 0.015, 0.015],
  ] as const;
  const vertex: number[][] = [],
    face: number[][] = [],
    colors: Color4[] = [];
  const facets = ['#e0ffff', '#76dfff', '#4e95cb', '#addbff'];
  for (const [z, x, halfWidth, rise] of stations) {
    const start = vertex.length;
    vertex.push([x - halfWidth, 0, z], [x, rise, z], [x + halfWidth, 0, z], [x, -rise, z]);
    if (start === 0) continue;
    for (let side = 0; side < 4; side++) {
      const next = (side + 1) % 4;
      face.push([start - 4 + side, start - 4 + next, start + next, start + side]);
      colors.push(Color4.FromHexString(facets[side]! + 'ff'));
    }
  }
  return { custom: { vertex, face }, faceColors: colors };
}

export function createFrostBladeOrbit(scene: Scene) {
  const root = new TransformNode('Froze counter orbit', scene);
  const sword = MeshBuilder.CreatePolyhedron('Froze orbiting ice blade', swordShape(), scene);
  const ice = new StandardMaterial('Froze blade facets', scene);
  ice.disableLighting = true;
  ice.emissiveColor = Color3.White();
  ice.backFaceCulling = false;
  sword.material = ice;
  sword.isPickable = false;
  const radius = iceBlades.radius * 0.83;
  const paths: Vector3[][] = [[], []];
  const colors: Color4[] = [];
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= 16; i++) {
      const t = i / 16,
        angle = -0.16 - t * 0.82;
      const r = radius + (side - 0.5) * 0.48 * (1 - t);
      paths[side]!.push(new Vector3(r * Math.cos(angle) - radius, 0.05, r * Math.sin(angle)));
      colors.push(new Color4(0.32, 0.82, 1, (1 - t) * (side ? 0.52 : 0.16)));
    }
  }
  const wake = MeshBuilder.CreateRibbon(
    'Froze ice blade wake',
    { pathArray: paths, colors },
    scene,
  );
  const mist = new StandardMaterial('Froze blade wake', scene);
  mist.disableLighting = true;
  mist.emissiveColor = Color3.White();
  mist.backFaceCulling = false;
  mist.disableDepthWrite = true;
  wake.material = mist;
  wake.hasVertexAlpha = true;
  wake.isPickable = false;
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const blade = i ? sword.clone(sword.name) : sword;
    const trail = i ? wake.clone(wake.name) : wake;
    for (const mesh of [blade, trail]) {
      mesh.parent = root;
      mesh.position.set(radius * Math.cos(angle), 0, radius * Math.sin(angle));
      mesh.rotation.y = -angle;
    }
    blade.rotation.z = 0.32;
  }
  return root;
}
