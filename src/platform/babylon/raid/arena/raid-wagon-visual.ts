import {
  type Material,
  Mesh,
  MeshBuilder,
  type Scene,
  TransformNode,
  Vector3,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';
import { RAID_HZ } from '../../../../game/raid/raid-rules.ts';
import { raidRoadTravel } from '../../../../game/raid/movement/runner-motion.ts';
import { WAGON_BODY, wagonHeading } from '../../../../game/raid/arena/wagon.ts';
import type { RaidPoint } from '../../../../game/raid/raid-view.ts';
import type { RaidTargetBody } from '../../../../features/raid/aim/raid-target-pick.ts';
import type { RaidSunShadows } from './raid-sun-shadows.ts';
import { createRaidWagonCommander } from './raid-wagon-commander.ts';
import { createRaidWagonMaterials } from './raid-wagon-materials.ts';
import { createRaidWagonStreamer } from './raid-wagon-streamer.ts';

const deckHeight = 1.3;
const commanderZ = -0.64;
const wheelRadius = 0.77;
const halfTrack = 1.62;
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

function tailGuard(scene: Scene, frame: TransformNode, side: number, metal: Material) {
  const guard = new Mesh('wagon curved tail guard', scene);
  guard.parent = frame;
  guard.material = metal;
  guard.isPickable = false;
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
  return guard;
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
  fittings.isPickable = false;
}

function roadJolt(distance: number) {
  const wave = Math.cos(distance * 3.25 + 0.4 * Math.sin(distance * 0.92));
  return Math.max(0, (wave + 0.12) / 1.12) ** 2 * 0.058;
}

export function createRaidWagonVisual(scene: Scene, sunShadows?: RaidSunShadows) {
  const { iron, fittings, oak, heartwood, copper, lacquer } = createRaidWagonMaterials(scene);
  const root = new TransformNode('siege wagon', scene);
  const heading = new TransformNode('wagon heading', scene);
  heading.parent = root;
  const suspension = new TransformNode('wagon suspension', scene);
  suspension.parent = heading;
  function part(name: string, y: number) {
    const group = new TransformNode(name, scene);
    group.parent = heading;
    group.position.y = y;
    return group;
  }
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
    mesh.isPickable = false;
    if (material === oak || material === heartwood)
      alignTimberGrain(mesh, [w, h, d], 0.54 + x * 0.296 + y * 0.21 + z * 0.135);
    return mesh;
  }
  const frame = part('wagon chassis', 1.05);
  const cargo = part('wagon cargo', deckHeight);
  frame.parent = cargo.parent = suspension;
  const casters = [
    box('wagon bed', frame, 0, 0, 0.2, 3.15, 0.36, 3.13, heartwood),
    box('wagon tail beam', frame, 0, -0.1, -1.52, 3.18, 0.28, 0.25, heartwood),
    box('wagon cargo crate', cargo, -0.62, 0.53, 1.08, 1.32, 1.06, 1.17, oak),
    box('wagon cargo locker', cargo, 0.63, 0.39, 1.16, 1.08, 0.78, 1.03, heartwood),
  ];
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
  for (const [name, pieces] of [
    ['wagon tail ramp', ramps],
    ['wagon red ramp braces', trim],
    ['wagon ramp fasteners', rivets],
  ] as const) {
    // Bake the decorative planks and fittings into one draw per material.
    const detail = Mesh.MergeMeshes(pieces, false);
    if (!detail) continue;
    detail.name = name;
    detail.setParent(frame);
    detail.isPickable = false;
    if (pieces === ramps) casters.push(detail);
  }
  for (const piece of [...rivets, ...trim, ...ramps]) piece.dispose();
  for (const side of [-1, 1]) {
    const rail = box('wagon side rail', frame, side * 1.44, 0.64, 0.33, 0.14, 0.25, 2.6, oak);
    casters.push(rail);
    for (const z of [-1.0, 1.54]) {
      box('wagon rail post', frame, side * 1.44, 0.41, z, 0.21, 0.92, 0.2, heartwood);
      box('wagon iron corner', frame, side * 1.44, 0.87, z, 0.24, 0.13, 0.23, iron);
      box('wagon red rail brace', frame, side * 1.44, 0.76, z, 0.25, 0.11, 0.24, lacquer);
    }
    box('wagon tail ferrule', frame, side * 1.45, 0.1, -1.81, 0.26, 0.35, 0.19, iron);
    box('wagon cargo strap', cargo, -0.62 + side * 0.42, 0.55, 1.08, 0.09, 1.13, 1.22, copper);
    casters.push(tailGuard(scene, frame, side, iron));
  }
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
    shot.isPickable = false;
  }
  const standard = new TransformNode('wagon standard', scene);
  standard.parent = cargo;
  standard.position.set(1.24, 0, 1.25);
  standard.rotation.y = Math.PI;
  box('wagon banner pole', standard, 0, 1.27, 0, 0.09, 2.32, 0.09, heartwood);
  box('wagon banner crossbeam', standard, 0.37, 2.27, 0, 0.99, 0.075, 0.075, oak);
  const drawBanner = createRaidWagonStreamer(scene, standard, 2.27, 'banner');
  const wheels: {
    carrier: TransformNode;
    axle: TransformNode;
    side: number;
    z: number;
    throwDistance: number;
  }[] = [];
  for (const side of [-1, 1]) {
    for (const z of [-1.13, 1.13]) {
      const carrier = part('wagon wheel mount', wheelRadius);
      carrier.position.set(side * halfTrack, wheelRadius, z);
      const axle = new TransformNode('axle', scene);
      axle.parent = carrier;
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
      wheel.isPickable = false;
      const bandUV = wheel.getVerticesData(VertexBuffer.UVKind)!;
      for (let i = 0; i < bandUV.length; i += 2) {
        bandUV[i] = bandUV[i]! * 0.54 + (side < 0 ? 0.17 : 0.38);
        bandUV[i + 1] = bandUV[i + 1]! * 2;
      }
      wheel.setVerticesData(VertexBuffer.UVKind, bandUV);
      wheel.convertToFlatShadedMesh();
      casters.push(wheel);
      for (const ang of [0, Math.PI / 3, (Math.PI * 2) / 3])
        box('wheel spokes', axle, 0, 0, 0, 0.14, 1.34, 0.14, oak).rotation.x = ang;
      const hub = MeshBuilder.CreateCylinder(
        'wagon wheel hub',
        { diameter: 0.4, height: 0.26, tessellation: 10 },
        scene,
      );
      hub.parent = axle;
      hub.rotation.z = Math.PI / 2;
      hub.material = fittings;
      hub.isPickable = false;
      addWheelFittings(scene, axle, side, fittings);
      // The near-side wheel rolls clear; the others settle against the frame.
      const throwDistance = side > 0 && z < 0 ? 2.25 : z < 0 ? 0.82 : 0.43;
      wheels.push({ carrier, axle, side, z, throwDistance });
    }
  }
  const commander = part('wagon commander', deckHeight);
  commander.parent = suspension;
  commander.position.z = commanderZ;
  const keeper = createRaidWagonCommander(scene, commander);
  const carriageMeshes = root.getChildMeshes();
  sunShadows?.setCasters(root, [...casters, ...keeper.casters]);
  for (const mesh of carriageMeshes) mesh.overlayColor.set(1, 1, 1);
  const hull = box(
    'wagon hit volume',
    root,
    0,
    1.7,
    0,
    2 * WAGON_BODY.halfWidth,
    3.4,
    2 * WAGON_BODY.halfDepth,
    iron,
  );
  hull.visibility = 0;
  const { scale } = keeper;
  const hit = box(
    'commander hit volume',
    commander,
    0,
    1.11 * scale,
    0,
    1.55 * scale,
    2.25 * scale,
    0.98 * scale,
    iron,
  );
  hit.visibility = 0;
  const body: RaidTargetBody = { target: 'wagon', meshes: [hull, hit] };
  let flash = 0;
  let wrecked = false;

  function draw(
    center: RaidPoint,
    roadTick: number,
    damageFlash: number,
    wreckTicks?: number,
    reducedMotion = false,
  ) {
    root.position.set(center.x, 0, center.z);
    const yaw = wagonHeading(roadTick);
    heading.rotation.y = yaw;
    if (flash !== damageFlash) {
      flash = damageFlash;
      for (const mesh of carriageMeshes) {
        mesh.renderOverlay = flash > 0;
        mesh.overlayAlpha = flash;
      }
    }
    const roadDistance = raidRoadTravel(roadTick);
    const frontJolt = reducedMotion ? 0 : roadJolt(roadDistance + 1.13);
    const rearJolt = reducedMotion ? 0 : roadJolt(roadDistance - 1.13);
    suspension.position.y = (frontJolt + rearJolt) * 0.63;
    suspension.rotation.x = (rearJolt - frontJolt) * 0.38;
    suspension.rotation.z = reducedMotion ? 0 : Math.sin(roadDistance * 2.12) * 0.012;
    // The outside wheels cover more distance as the body turns.
    for (const { axle, side } of wheels)
      axle.rotation.x = (roadDistance - side * halfTrack * yaw) / wheelRadius;
    if (wreckTicks === undefined && !wrecked) return;
    wrecked = wreckTicks !== undefined;
    // Sample from the verdict, including skipped frames or a new match resetting to age zero.
    const seconds = (wreckTicks ?? 0) / RAID_HZ;
    const progress = (duration: number, delay = 0) =>
      Math.min(1, Math.max(0, (seconds - delay) / duration));
    const tip = progress(0.85);
    const drop = tip * tip * (3 - 2 * tip);
    frame.position.set(-0.25 * drop, 1.05 - 0.38 * drop, 0.28 * drop);
    frame.rotation.set(-0.09 * drop, -0.11 * drop, 0.24 * drop + 0.13 * Math.sin(Math.PI * tip));
    const slide = progress(1.08, 0.08);
    const arc = Math.sin(Math.PI * slide);
    cargo.position.set(1.55 * slide, deckHeight - 1.1 * slide + 0.6 * arc, -2.24 * slide);
    cargo.rotation.set(-0.09 * slide, 0.64 * slide, -0.32 * slide - 0.23 * arc);
    const fall = progress(1.2);
    commander.position.set(
      -2.8 * fall,
      deckHeight - 0.95 * fall + 0.64 * Math.sin(Math.PI * fall),
      commanderZ - 1.58 * fall,
    );
    commander.rotation.set(-0.12 * fall, -0.56 * fall, 1.36 * fall);
    for (const { axle, carrier, side, z, throwDistance } of wheels) {
      const flight = progress(0.86 + 0.3 * throwDistance, 0.07);
      const travel = flight * (2 - flight);
      const lean = (z < 0 ? 1.34 : 0.63) * travel;
      carrier.position.set(
        side * (halfTrack + throwDistance * travel),
        wheelRadius * Math.cos(lean) +
          0.105 * Math.sin(lean) +
          throwDistance * 0.21 * Math.sin(Math.PI * flight),
        z + (z < 0 ? -0.67 : 0.21) * throwDistance * travel,
      );
      carrier.rotation.set(0, -side * travel * 0.35, side * lean);
      axle.rotation.x += (throwDistance * travel) / wheelRadius;
    }
  }
  return {
    draw,
    body,
    commander,
    drawCommander(...args: Parameters<typeof keeper.draw>) {
      keeper.draw(...args);
      drawBanner(args[0], args[2]?.reducedMotion ?? false);
    },
    async loadCommander(source?: string | ArrayBufferView, mask?: string | ArrayBufferView) {
      const results = await Promise.allSettled([keeper.load(source), keeper.loadMask(mask)]);
      const restored = results.flatMap((part) => (part.status === 'fulfilled' ? part.value : []));
      if (!restored.length) return;
      for (const mesh of restored) {
        mesh.overlayColor.set(1, 1, 1);
        mesh.renderOverlay = flash > 0;
        mesh.overlayAlpha = flash;
      }
      carriageMeshes.push(...restored);
      sunShadows?.setCasters(root, [
        ...casters,
        ...keeper.casters.filter((mesh) => mesh.isEnabled(false)),
        ...restored,
      ]);
    },
    markerHeight: deckHeight + 3.4 * scale,
    setVisible(visible: boolean) {
      root.setEnabled(visible);
    },
  };
}
