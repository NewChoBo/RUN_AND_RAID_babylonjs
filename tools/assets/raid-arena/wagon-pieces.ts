// Builds the siege wagon and its commander as Babylon meshes for `bake-raid-arena.mjs` to export as
// GLB models, one per moving part, each around its own pivot. The raid scene places the parts.
import { arenaTexture } from '#content/terrain/texture-url.ts';
import {
  Color3,
  LoadAssetContainerAsync,
  type Material,
  Matrix,
  Mesh,
  MeshBuilder,
  type Node,
  PBRMaterial,
  Quaternion,
  type Scene,
  Texture,
  TransformNode,
  Vector3,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { RAID_WAGON_RIG, type RaidWagonPart } from '#content/raid/arena/wagon-rig.ts';

const { wheelRadius, standard, bannerKnotY, commander: rider } = RAID_WAGON_RIG;

const wheelProfile = [
  [0.597, -0.153],
  [0.708, -0.153],
  [wheelRadius, -0.11],
  [wheelRadius, 0.11],
  [0.708, 0.153],
  [0.597, 0.153],
  [0.597, -0.153],
] as const;
const guardSections = [
  [-0.18, -1.67, 0.25, 0.2],
  [0.12, -1.77, 0.24, 0.24],
  [0.45, -1.79, 0.19, 0.18],
  [0.77, -1.71, 0.11, 0.12],
  [1.03, -1.54, 0.017, 0.024],
] as const;

/** The weathered wood and iron, as the game drew them with plain metals. */
function wagonMaterials(scene: Scene) {
  const albedo = (surface: 'wood' | 'iron') =>
    new Texture(arenaTexture(`wagon-weathered-${surface}`) + '.webp', scene);
  const textures = { wood: albedo('wood'), iron: albedo('iron') };
  function material(
    name: string,
    surface: keyof typeof textures,
    tint: string,
    metal: number,
    roughness = 1,
  ) {
    const part = new PBRMaterial('wagon ' + name, scene);
    part.albedoColor = Color3.FromHexString(tint);
    part.albedoTexture = textures[surface];
    part.metallic = metal * 0.45;
    part.roughness = 0.86 * roughness;
    return part;
  }
  return {
    oak: material('weathered oak', 'wood', '#fff7ec', 0),
    heartwood: material('darkened oak', 'wood', '#ae8a72', 0),
    iron: material('road-worn iron', 'iron', '#f3f6fa', 0.32),
    fittings: material('worn iron fittings', 'iron', '#ffffff', 0.35, 0.88),
    copper: material('tarnished straps', 'iron', '#d4b190', 0.25),
    lacquer: material('worn red paint', 'iron', '#ff6a5f', 0.14),
  };
}

function tailGuard(scene: Scene, frame: TransformNode, side: number, metal: Material) {
  const guard = new Mesh('wagon curved tail guard', scene);
  guard.parent = frame;
  guard.material = metal;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices = [0, 2, 1, 0, 3, 2];
  for (const [i, [y, z, width, depth]] of guardSections.entries()) {
    const x = side * (1.44 - i * 0.031);
    for (const [dx, dz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      positions.push(x + (dx * width) / 2, y, z + (dz * depth) / 2);
      uvs.push(0.5 + dx * 0.27 + dz * 0.13, i / (guardSections.length - 1));
    }
    if (i === 0) continue;
    for (let j = 0; j < 4; j++) {
      const a = (i - 1) * 4 + j;
      const b = (i - 1) * 4 + ((j + 1) % 4);
      indices.push(a, b, a + 4, b, b + 4, a + 4);
    }
  }
  indices.push(16, 17, 18, 16, 18, 19);
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  Object.assign(data, { positions, indices, normals, uvs });
  data.applyToMesh(guard);
  guard.convertToFlatShadedMesh();
}

function alignTimberGrain(mesh: Mesh, size: readonly number[], offset: number) {
  const longest = size.indexOf(Math.max(...size));
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind)!;
  const uvs = mesh.getVerticesData(VertexBuffer.UVKind)!;
  for (let p = 0, uv = 0; p < positions.length; p += 3, uv += 2) {
    const face = normals[p] ? 0 : normals[p + 1] ? 1 : 2;
    const along = face !== longest ? longest : (face + 1) % 3;
    const across = 3 - face - along;
    const halfWidth = size[across]! * 0.5;
    const span = Math.min(0.7, halfWidth * 0.34);
    uvs[uv] = offset + (positions[p + across]! / halfWidth) * span;
    uvs[uv + 1] = positions[p + along]! * 0.52;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
}

function addWheelFittings(scene: Scene, axle: TransformNode, side: number, iron: Material) {
  const parts: Mesh[] = [];
  function pin(name: string, length: number, diameter: number, tip: number, x: number) {
    const part = MeshBuilder.CreateCylinder(
      name,
      { height: length, diameterTop: tip, diameterBottom: diameter, tessellation: 4 },
      scene,
    );
    part.material = iron;
    part.parent = axle;
    part.rotation.z = (-side * Math.PI) / 2;
    part.position.x = side * x;
    parts.push(part);
    return part;
  }
  pin('wagon axle spike', 0.19, 0.24, 0.016, 0.174);
  for (let stud = 0; stud < 8; stud++) {
    const angle = (stud * Math.PI) / 4 + Math.PI / 16;
    const part = pin('wagon rim spike', 0.071, 0.082, 0.017, 0.174);
    part.position.y = 0.662 * Math.cos(angle);
    part.position.z = 0.662 * Math.sin(angle);
  }
  const fittings = Mesh.MergeMeshes(parts, true);
  if (!fittings) return;
  fittings.name = 'wagon wheel spikes';
  fittings.setParent(axle);
}

// Cross sections of a streamer from the tied end to the tip, in the coordinates of its pole.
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

/** A cloth tied to a pole at `knotY`, in the shape it hangs in at rest. */
function streamer(scene: Scene, pole: TransformNode, knotY: number, banner: boolean) {
  const sections = banner ? bannerSections : staffSections;
  const name = banner ? 'wagon red banner' : 'commander staff cloth';
  const mesh = new Mesh(name, scene);
  mesh.parent = pole;
  const fabric = effectMaterial(scene, name, banner ? '#ffffff' : '#be9455');
  if (banner) {
    const paint = new Texture(arenaTexture('wagon-banner.webp'), scene);
    paint.wrapU = paint.wrapV = Texture.CLAMP_ADDRESSMODE;
    fabric.diffuseTexture = paint;
  }
  fabric.backFaceCulling = false;
  fabric.twoSidedLighting = true;
  mesh.material = fabric;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  for (const [i, [x, height, droop]] of sections.entries()) {
    const t = i / (sections.length - 1);
    const y = knotY + droop + Math.sin(-4.5 * t) * 0.095 * t;
    const z = -0.02 - 0.42 * t + Math.sin(0.6 - 6 * t) * 0.085 * t;
    positions.push(x, y + height / 2, z, x + 0.04 * t, y - height / 2, z - 0.045 * t);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const uvs = sections.flatMap((_, i) => {
    const t = i / (sections.length - 1);
    return [t, 1, t, 0];
  });
  const data = new VertexData();
  Object.assign(data, { positions, indices, normals, uvs });
  data.applyToMesh(mesh);
}

const witchDoctor = './assets/raid/characters/base/models/base-witchdoctor.glb';
const witchDoctorMask = './assets/raid/arena/models/witchdoctor-mask.glb';
// The supplied Max scene starts four units above the ground and has unrigged parts.
const sourceUnit = 0.02;
const sourceFootY = 4.114169;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const ease = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

function extendArm(shape: VertexData, pivot: Vector3) {
  const positions = shape.positions!;
  const normals = shape.normals!;
  const { armSpan, armDrop } = rider;
  const bindY = pivot.y + sourceFootY * sourceUnit;
  const normal = Vector3.Zero();
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = pivot.x + (positions[i]! - pivot.x) * armSpan;
    positions[i + 1] = bindY + (positions[i + 1]! - bindY) * armDrop;
    normal.set(normals[i]! / armSpan, normals[i + 1]! / armDrop, normals[i + 2]!).normalize();
    normal.toArray(normals, i);
  }
}

function bendLeg(shape: VertexData, side: 1 | -1) {
  const positions = shape.positions!;
  const normals = shape.normals!;
  const { legHeight, kneeReach, footSpread } = rider;
  const sole = sourceFootY * sourceUnit;
  const thighHeight = 1.2;
  const normal = Vector3.Zero();
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1]! - sole;
    const along = clamp(y / thighHeight, 0, 1);
    const wave = Math.sin(Math.PI * along);
    const knee = wave ** 3;
    const hipSlope = (6 * along * (1 - along)) / thighHeight;
    const kneeSlope = (3 * Math.PI * wave ** 2 * Math.cos(Math.PI * along)) / thighHeight;
    positions[i] = positions[i]! + side * footSpread * (1 - ease(along));
    positions[i + 1] = sole + y * legHeight;
    positions[i + 2] = positions[i + 2]! - kneeReach * knee;
    // Keep the sole flat and transform normals with the local bend.
    const nx = normals[i]!;
    const nz = normals[i + 2]!;
    const ny =
      (normals[i + 1]! + side * footSpread * hipSlope * nx + kneeReach * kneeSlope * nz) /
      legHeight;
    normal.set(nx, ny, nz).normalize().toArray(normals, i);
  }
}

/** Every part of the wagon around its own pivot, by part. */
export async function raidWagonPieces(scene: Scene) {
  const pieces = new Map<RaidWagonPart, TransformNode>();
  /** A part's pivot, at the origin. A commander part carries the rider's scale. */
  function piece(part: RaidWagonPart, scale = 1) {
    const root = new TransformNode('raid-wagon-' + part, scene);
    root.scaling.setAll(scale);
    pieces.set(part, root);
    return root;
  }
  const { iron, fittings, oak, heartwood, copper, lacquer } = wagonMaterials(scene);
  function box(
    name: string,
    parent: TransformNode,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: Material,
  ) {
    const mesh = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = material;
    if (material === oak || material === heartwood)
      alignTimberGrain(mesh, [w, h, d], 0.54 + x * 0.296 + y * 0.21 + z * 0.135);
    return mesh;
  }

  // The chassis: bed, tail ramp, rails and guards.
  const frame = piece('chassis');
  box('wagon bed', frame, 0, 0, 0.2, 3.15, 0.36, 3.13, heartwood);
  box('wagon tail beam', frame, 0, -0.1, -1.52, 3.18, 0.28, 0.25, heartwood);
  const ramps: Mesh[] = [];
  const trim: Mesh[] = [];
  const rivets: Mesh[] = [];
  for (const x of [-1.15, -0.575, 0, 0.575, 1.15]) {
    box('wagon deck plank', frame, x, 0.2, 0.195, 0.56, 0.1, 3.25, oak);
    const ramp = box('wagon tail plank', frame, x, 0.101, -1.655, 0.547, 0.14, 0.57, oak);
    ramp.rotation.x = -0.43;
    ramps.push(ramp);
    for (const z of [-0.233, 0.23]) {
      trim.push(box('wagon red ramp brace', ramp, 0, 0.081, z, 0.553, 0.045, 0.11, lacquer));
      for (const studX of [-0.17, 0.17])
        rivets.push(box('wagon brace rivet', ramp, studX, 0.111, z, 0.045, 0.027, 0.046, iron));
    }
  }
  for (const [name, parts] of [
    ['wagon tail ramp', ramps],
    ['wagon red ramp braces', trim],
    ['wagon ramp fasteners', rivets],
  ] as const) {
    // One draw per material for the decorative planks and fittings.
    const detail = Mesh.MergeMeshes(parts, false);
    if (!detail) continue;
    detail.name = name;
    detail.setParent(frame);
  }
  for (const part of [...rivets, ...trim, ...ramps]) part.dispose();
  for (const side of [-1, 1]) {
    box('wagon side rail', frame, side * 1.44, 0.64, 0.33, 0.14, 0.25, 2.6, oak);
    for (const z of [-1.0, 1.54]) {
      box('wagon rail post', frame, side * 1.44, 0.41, z, 0.21, 0.92, 0.2, heartwood);
      box('wagon iron corner', frame, side * 1.44, 0.87, z, 0.24, 0.13, 0.23, iron);
      box('wagon red rail brace', frame, side * 1.44, 0.76, z, 0.25, 0.11, 0.24, lacquer);
    }
    box('wagon tail ferrule', frame, side * 1.45, 0.1, -1.81, 0.26, 0.35, 0.19, iron);
    tailGuard(scene, frame, side, iron);
  }

  // The cargo, with the banner's pole.
  const cargo = piece('cargo');
  box('wagon cargo crate', cargo, -0.62, 0.53, 1.08, 1.32, 1.06, 1.17, oak);
  box('wagon cargo locker', cargo, 0.63, 0.39, 1.16, 1.08, 0.78, 1.03, heartwood);
  for (const side of [-1, 1])
    box('wagon cargo strap', cargo, -0.62 + side * 0.42, 0.55, 1.08, 0.09, 1.13, 1.22, copper);
  for (const [x, y, z, diameter] of [
    [-0.88, 1.212, 0.96, 0.45],
    [-0.48, 1.21, 1.15, 0.43],
    [-0.67, 1.51, 1.1, 0.36],
    [0.42, 0.98, 1.15, 0.44],
    [0.8, 0.977, 1.05, 0.4],
  ] as const) {
    const shot = MeshBuilder.CreateSphere('wagon iron ballast', { diameter, segments: 5 }, scene);
    shot.parent = cargo;
    shot.position.set(x, y, z);
    shot.material = iron;
  }
  const pole = new TransformNode('wagon standard', scene);
  pole.parent = cargo;
  pole.position.set(standard.x, 0, standard.z);
  pole.rotation.y = Math.PI;
  box('wagon banner pole', pole, 0, 1.27, 0, 0.09, 2.32, 0.09, heartwood);
  box('wagon banner crossbeam', pole, 0.37, bannerKnotY, 0, 0.99, 0.075, 0.075, oak);
  streamer(scene, piece('banner'), bannerKnotY, true);

  // A wheel on each side, around its axle. Its studs point outward.
  for (const side of [-1, 1]) {
    const axle = piece(side < 0 ? 'wheel-left' : 'wheel-right');
    const wheel = MeshBuilder.CreateLathe(
      'iron wheel',
      {
        shape: wheelProfile.map(([radius, width]) => new Vector3(radius, width, 0)),
        tessellation: 16,
        closed: false,
      },
      scene,
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.parent = axle;
    wheel.material = iron;
    const bandUV = wheel.getVerticesData(VertexBuffer.UVKind)!;
    for (let i = 0; i < bandUV.length; i += 2) {
      bandUV[i] = bandUV[i]! * 0.54 + (side < 0 ? 0.17 : 0.38);
      bandUV[i + 1] = bandUV[i + 1]! * 2;
    }
    wheel.setVerticesData(VertexBuffer.UVKind, bandUV);
    wheel.convertToFlatShadedMesh();
    for (const angle of [0, Math.PI / 3, (Math.PI * 2) / 3])
      box('wheel spokes', axle, 0, 0, 0, 0.14, 1.34, 0.14, oak).rotation.x = angle;
    const hub = MeshBuilder.CreateCylinder(
      'wagon wheel hub',
      { diameter: 0.4, height: 0.26, tessellation: 10 },
      scene,
    );
    hub.parent = axle;
    hub.rotation.z = Math.PI / 2;
    hub.material = fittings;
    addWheelFittings(scene, axle, side, fittings);
  }

  // The commander: a witch doctor whose parts each hang from one joint.
  const hide = effectMaterial(scene, 'witch doctor hide', '#738257');
  const cloth = effectMaterial(scene, 'witch doctor leather and cloth', '#704835');
  hide.backFaceCulling = cloth.backFaceCulling = false;
  const ironCap = effectMaterial(scene, 'witch doctor black iron', '#454954');
  const clothTie = effectMaterial(scene, 'witch doctor cloth tie', '#9e7541');
  const wood = effectMaterial(scene, 'witch doctor staff wood', '#76533a');
  const focus = effectMaterial(scene, 'witch doctor staff band', '#786342');
  const { scale, hipY, head, shoulder, shaftLift, clothY, maskMountY } = rider;
  const hips = new Vector3(0, hipY, 0);
  const pivots = {
    legs: Vector3.Zero(),
    body: hips,
    head: hips.add(new Vector3(head.x, head.y, head.z)),
    'arm-staff': hips.add(new Vector3(shoulder.x, shoulder.y, shoulder.z)),
    'arm-free': hips.add(new Vector3(-shoulder.x, shoulder.y, shoulder.z)),
  } as const;
  function place(mesh: Mesh, parent: TransformNode, y: number, material: Material) {
    mesh.parent = parent;
    mesh.position.y = y;
    mesh.material = material;
    return mesh;
  }
  const staff = piece('staff', scale);
  const staffBand = piece('staff-band', scale);
  place(
    MeshBuilder.CreateCylinder(
      'commander staff shaft',
      { height: 2.68, diameterTop: 0.089, diameterBottom: 0.114, tessellation: 7 },
      scene,
    ),
    staff,
    0.61 + shaftLift,
    wood,
  );
  place(
    MeshBuilder.CreateCylinder(
      'commander staff end cap',
      { diameter: 0.11, height: 0.09, tessellation: 7 },
      scene,
    ),
    staff,
    1.94 + shaftLift,
    ironCap,
  );
  place(
    MeshBuilder.CreateTorus(
      'commander staff cloth tie',
      { diameter: 0.117, thickness: 0.049, tessellation: 8 },
      scene,
    ),
    staff,
    clothY,
    clothTie,
  );
  streamer(scene, piece('staff-cloth', scale), clothY, false);
  place(
    MeshBuilder.CreateCylinder(
      'commander staff band',
      { diameter: 0.101, height: 0.04, tessellation: 7 },
      scene,
    ),
    staffBand,
    1.84 + shaftLift,
    focus,
  );

  const model = await LoadAssetContainerAsync(witchDoctor, scene, { pluginExtension: '.glb' });
  const parts = new Map(model.meshes.map((mesh) => [mesh.name, mesh]));
  const joints = {
    legs: piece('legs', scale),
    body: piece('body', scale),
    head: piece('head', scale),
    'arm-staff': piece('arm-staff', scale),
    'arm-free': piece('arm-free', scale),
  };
  const specs = [
    { name: 'Shaman1', joint: 'body', material: cloth },
    { name: 'Object031', joint: 'head', material: hide },
    { name: 'Object031', joint: 'head', material: hide, mirror: true },
    { name: 'Object029', joint: 'arm-staff', material: hide },
    { name: 'Object029', joint: 'arm-free', material: hide, mirror: true },
    { name: 'Object030', joint: 'legs', material: cloth },
    { name: 'Object030', joint: 'legs', material: cloth, mirror: true },
  ] as const;
  for (const { name, joint, material, ...side } of specs) {
    const mirror = 'mirror' in side;
    const source = parts.get(name);
    if (!(source instanceof Mesh) || !source.getTotalVertices())
      throw new Error('Witch doctor is missing ' + name);
    // Use the supplied local transforms, face the pursuers and offset into each joint's pivot.
    const authored = Matrix.Compose(
      source.scaling,
      source.rotationQuaternion ?? Quaternion.Identity(),
      source.position,
    );
    const handedness = Matrix.Scaling(mirror ? -sourceUnit : sourceUnit, sourceUnit, -sourceUnit);
    const shape = VertexData.ExtractFromMesh(source, true, true).transform(
      authored.multiply(handedness),
    );
    const pivot = pivots[joint];
    if (name === 'Object029') extendArm(shape, pivot);
    if (name === 'Object030') bendLeg(shape, mirror ? -1 : 1);
    const mesh = place(
      new Mesh(name + (mirror ? ' reflected' : ' restored'), scene),
      joints[joint],
      0,
      material,
    );
    shape.applyToMesh(mesh);
    // Baked glTF vertices retain the source face winding after reflection.
    mesh.sideOrientation = source.sideOrientation;
    pivot.scaleToRef(-1, mesh.position);
    mesh.position.y -= sourceFootY * sourceUnit;
    if (name === 'Object031') {
      // Fit the original crown inside the wooden mask's curved sides and dipped brow.
      mesh.scaling.set(0.8, 1, 0.66);
      mesh.position.multiplyInPlace(mesh.scaling);
      mesh.position.y -= 0.26;
      mesh.position.z -= 0.14;
    }
  }
  model.dispose();

  const mask = await LoadAssetContainerAsync(witchDoctorMask, scene, { pluginExtension: '.glb' });
  mask.addAllToScene();
  const carrier = mask.meshes[0]!;
  carrier.name = 'commander carved mask';
  carrier.parent = joints.head;
  carrier.position.y = maskMountY;

  const nodes: Partial<Record<RaidWagonPart, Node[]>> = {};
  for (const [part, root] of pieces) nodes[part] = [root, ...root.getDescendants(false)];
  return nodes as Record<RaidWagonPart, Node[]>;
}
