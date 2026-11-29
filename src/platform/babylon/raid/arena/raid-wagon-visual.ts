import {
  MeshBuilder,
  type Scene,
  type StandardMaterial,
  Texture,
  TransformNode,
} from '@babylonjs/core';
import { RAID_HZ } from '../../../../game/raid/raid-rules.ts';
import { raidRoadTravel } from '../../../../game/raid/movement/runner-motion.ts';
import { WAGON_BODY } from '../../../../game/raid/arena/wagon.ts';
import type { RaidPoint } from '../../../../game/raid/raid-view.ts';
import { raidMaterial } from '../effects/raid-material.ts';
import type { RaidTargetBody } from '../../../../features/raid/aim/raid-target-pick.ts';
import type { RaidSunShadows } from './raid-sun-shadows.ts';

export function createRaidWagonVisual(
  scene: Scene,
  red: StandardMaterial,
  sunShadows?: RaidSunShadows,
) {
  const iron = raidMaterial(scene, 'tempered iron', '#424451', 0, 'steel'),
    oak = raidMaterial(scene, 'wagon oak', '#aa8263'),
    brass = raidMaterial(scene, 'bronze bands', '#cba264', 0, 'bronze'),
    ember = raidMaterial(scene, 'ward amber', '#ffb355', 0.65, 'gem');
  oak.diffuseTexture = new Texture(
    './assets/raid/arena/textures/old_wooden_floor_01_diff_1k.jpg',
    scene,
  );
  const root = new TransformNode('siege wagon', scene);
  function part(name: string, y: number) {
    const group = new TransformNode(name, scene);
    group.parent = root;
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
    material: StandardMaterial,
  ) {
    const mesh = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    mesh.parent = parent;
    mesh.position.set(x, y, z);
    mesh.material = material;
    mesh.isPickable = false;
    return mesh;
  }
  const frame = part('wagon chassis', 1.05);
  const cargo = part('wagon roof load', 2.85);
  // Small trim lies inside the chassis silhouette. Only the outer pieces need a shadow draw.
  const casters = [
    box('wagon bed', frame, 0, 0, 0, 3.4, 0.4, 3.55, iron),
    box('wagon keep', frame, 0, 0.9, 0, 2.88, 1.6, 3.25, oak),
    box('armored crown', cargo, 0, 0, 0, 3.28, 0.32, 3.6, iron),
  ];
  for (const x of [-1.25, 1.25]) {
    box('band', frame, x, 0.93, 0, 0.18, 1.85, 3.35, brass);
    for (const z of [-1.4, 1.4])
      casters.push(box('crown spike', cargo, x, 0.27, z, 0.3, 0.55, 0.35, brass));
  }
  box('rear standard', frame, 0, 0.87, -1.66, 1.25, 1.38, 0.09, red);
  const seal = box('boss seal', frame, 0, 0.97, -1.74, 0.53, 0.53, 0.1, ember);
  seal.rotation.z = Math.PI / 4;
  const wheels: {
    carrier: TransformNode;
    axle: TransformNode;
    side: number;
    z: number;
    throwDistance: number;
  }[] = [];
  for (const side of [-1, 1]) {
    for (const z of [-1.13, 1.13]) {
      const carrier = part('wagon wheel mount', 0.77);
      carrier.position.set(side * 1.62, 0.77, z);
      const axle = new TransformNode('axle', scene);
      axle.parent = carrier;
      const wheel = MeshBuilder.CreateTorus(
        'iron wheel',
        { diameter: 1.36, thickness: 0.21, tessellation: 18 },
        scene,
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.parent = axle;
      wheel.material = iron;
      casters.push(wheel);
      for (const ang of [0, Math.PI / 3, (Math.PI * 2) / 3])
        box('wheel spokes', axle, 0, 0, 0, 0.18, 1.34, 0.12, brass).rotation.x = ang;
      // The near-side wheel rolls clear; the others settle against the frame.
      const throwDistance = side > 0 && z < 0 ? 2.25 : z < 0 ? 0.82 : 0.43;
      wheels.push({ carrier, axle, side, z, throwDistance });
    }
  }
  const carriageMeshes = root.getChildMeshes();
  sunShadows?.setCasters(root, casters);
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
  const body: RaidTargetBody = { target: 'wagon', meshes: [hull] };
  const commander = part('wagon commander', 3.02);
  commander.position.z = -0.35;
  let flash = 0;
  let wrecked = false;

  function draw(center: RaidPoint, roadTick: number, damageFlash: number, wreckTicks?: number) {
    root.position.set(center.x, 0, center.z);
    if (flash !== damageFlash) {
      flash = damageFlash;
      for (const mesh of carriageMeshes) {
        mesh.renderOverlay = flash > 0;
        mesh.overlayAlpha = flash;
      }
    }
    const roll = raidRoadTravel(roadTick) / 0.77;
    for (const { axle } of wheels) axle.rotation.x = roll;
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
    cargo.position.set(1.55 * slide, 2.85 - 1.99 * slide + 0.6 * arc, -2.24 * slide);
    cargo.rotation.set(-0.09 * slide, 0.64 * slide, -0.32 * slide - 0.23 * arc);
    const fall = progress(1.2);
    commander.position.set(
      -2.8 * fall,
      3.02 - 2.54 * fall + 0.64 * Math.sin(Math.PI * fall),
      -0.35 - 1.58 * fall,
    );
    commander.rotation.set(-0.12 * fall, -0.56 * fall, 1.36 * fall);
    for (const { axle, carrier, side, z, throwDistance } of wheels) {
      const flight = progress(0.86 + 0.3 * throwDistance, 0.07);
      const travel = flight * (2 - flight);
      const lean = (z < 0 ? 1.34 : 0.63) * travel;
      carrier.position.set(
        side * (1.62 + throwDistance * travel),
        0.77 * Math.cos(lean) +
          0.105 * Math.sin(lean) +
          throwDistance * 0.21 * Math.sin(Math.PI * flight),
        z + (z < 0 ? -0.67 : 0.21) * throwDistance * travel,
      );
      carrier.rotation.set(0, -side * travel * 0.35, side * lean);
      axle.rotation.x = roll + (throwDistance * travel) / 0.77;
    }
  }
  return {
    draw,
    body,
    commander,
    setVisible(visible: boolean) {
      root.setEnabled(visible);
    },
    addCommanderTarget() {
      sunShadows?.setCasters(commander, commander.getChildMeshes());
      const hit = box('commander hit volume', commander, 0, 1.28, 0, 1.55, 2.55, 0.98, iron);
      hit.visibility = 0;
      body.meshes = [...body.meshes, hit];
    },
  };
}
