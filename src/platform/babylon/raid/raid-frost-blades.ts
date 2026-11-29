import {
  Color3,
  Color4,
  Constants,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  Vector3,
  type Scene,
} from '@babylonjs/core';

// The four Froze models place Bip001 Pelvis at 1.015–1.018 m above the grounded feet.
export const FROZE_COUNTER_HIP_HEIGHT = 1.02;
const counterArt = {
  count: 5,
  bladeRadiusMetres: 1.5,
  wakeStartMetres: 1.82,
  wakeEndMetres: 3.25,
};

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
  const facets = ['#f1fffc', '#bcfff7', '#75d3e8', '#defefa'];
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
  const { count, bladeRadiusMetres, wakeStartMetres, wakeEndMetres } = counterArt;
  const paths: Vector3[][] = [[], [], []];
  const colors: Color4[] = [];
  for (const [row, path] of paths.entries()) {
    for (let i = 0; i <= 16; i++) {
      const t = i / 16,
        angle = -0.045 - 0.29 * t * t;
      const r = wakeStartMetres + (wakeEndMetres - wakeStartMetres) * t;
      const taper = (row - 1) * 0.22 * (1 - t);
      path.push(new Vector3(r * Math.cos(angle), 0.04, r * Math.sin(angle) + taper));
      const alpha = row === 1 ? 0.94 * (1 - t) ** 1.5 : 0;
      colors.push(new Color4(0.5, 1, 0.94, alpha));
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
  mist.alphaMode = Constants.ALPHA_ADD;
  wake.material = mist;
  wake.hasVertexAlpha = true;
  wake.isPickable = false;
  for (let i = 0; i < count; i++) {
    const angle = (i * 2 * Math.PI) / count;
    const blade = i ? sword.clone(sword.name) : sword;
    const trail = i ? wake.clone(wake.name) : wake;
    blade.parent = trail.parent = root;
    blade.position.set(bladeRadiusMetres * Math.cos(angle), 0, bladeRadiusMetres * Math.sin(angle));
    blade.scaling.set(0.34, 0.37, 0.56);
    // The grip stays inward while the fading wake curves off the tip.
    blade.rotation.set(0, Math.PI / 2 - angle, 0.32);
    trail.rotation.y = -angle;
  }
  return root;
}
