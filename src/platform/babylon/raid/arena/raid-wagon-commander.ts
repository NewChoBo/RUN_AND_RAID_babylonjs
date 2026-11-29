import {
  LoadAssetContainerAsync,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  TransformNode,
  Vector3,
  VertexData,
  type Scene,
  type StandardMaterial,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { RAID_COUNTERS, type RaidCounter } from '../../../../game/raid/arena/raid-boss.ts';
import { RAID_LIGHTNING_ART } from '../../../../content/raid/arena/boss-lightning-art.ts';
import { raidModelUrl } from '../../../../content/raid/catalogs/model-url.ts';
import { raidMaterial } from '../effects/raid-material.ts';
import { createRaidWagonStreamer } from './raid-wagon-streamer.ts';

const sourceModel = './assets/raid/characters/base/models/base-witchdoctor.glb';
const maskModel = './assets/raid/arena/models/witchdoctor-mask.glb';
// The supplied Max scene starts four units above the ground and has unrigged parts.
const sourceUnit = 0.02;
const sourceFootY = 4.114169;
const riderScale = 0.74;
const maskMountY = -0.055;
const proportions = {
  armSpan: 1.44,
  armDrop: 1.11,
  legHeight: 0.72,
  kneeReach: 0.22,
  footSpread: 0.065,
  crouch: 0.35,
} as const;
const shaftLift = 0.41;
const gesture = {
  anticipationTicks: 22,
  swingTicks: 5,
  recoveryTicks: 15,
  breathTicks: 57,
  swayTicks: 72,
  hitRecoilTicks: 9,
} as const;
const tau = Math.PI * 2;
const ease = (value: number) => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

function extendArm(shape: VertexData, pivot: Vector3) {
  const positions = shape.positions!;
  const normals = shape.normals!;
  const { armSpan, armDrop } = proportions;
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
  const { legHeight, kneeReach, footSpread } = proportions;
  const sole = sourceFootY * sourceUnit;
  const thighHeight = 1.2;
  const normal = Vector3.Zero();
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1]! - sole;
    const along = Math.max(0, Math.min(1, y / thighHeight));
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

export function createRaidWagonCommander(scene: Scene, root: TransformNode) {
  const hide = raidMaterial(scene, 'witch doctor hide', '#738257');
  const cloth = raidMaterial(scene, 'witch doctor leather and cloth', '#704835');
  hide.backFaceCulling = cloth.backFaceCulling = false;
  const lacquer = raidMaterial(scene, 'witch doctor lacquered mask', '#ad4734');
  const iron = raidMaterial(scene, 'witch doctor black iron', '#454954');
  const clothTie = raidMaterial(scene, 'witch doctor cloth tie', '#9e7541');
  const wood = raidMaterial(scene, 'witch doctor staff wood', '#76533a');
  const focus = raidMaterial(scene, 'witch doctor staff band', '#786342');
  const rider = new TransformNode('commander body', scene);
  rider.parent = root;
  rider.scaling.setAll(riderScale);
  const pivots = new Map([[rider, Vector3.Zero()]]);

  function joint(name: string, parent: TransformNode, x: number, y: number, z: number) {
    const node = new TransformNode(name, scene);
    node.parent = parent;
    node.position.set(x, y, z);
    pivots.set(node, pivots.get(parent)!.add(node.position));
    return node;
  }
  function place(mesh: Mesh, node: TransformNode, y: number, material: StandardMaterial) {
    mesh.parent = node;
    mesh.position.y = y;
    mesh.material = material;
    mesh.isPickable = false;
    return mesh;
  }

  const hipY = 1.03;
  const hips = joint('commander hips', rider, 0, hipY, 0);
  const head = joint('commander head', hips, 0, 0.61, -0.03);
  const casting = joint('commander casting shoulder', hips, 0.23, 0.48, 0.02);
  const free = joint('commander free shoulder', hips, -0.23, 0.48, 0.02);
  const staff = joint(
    'commander staff',
    casting,
    0.49 * proportions.armSpan,
    -0.45 * proportions.armDrop,
    -0.04,
  );
  const torsoRotation = Quaternion.Identity();
  const armRotation = Quaternion.Identity();
  const staffOrientation = Quaternion.Identity();
  staff.rotationQuaternion = Quaternion.Identity();
  const shaft = place(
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
    iron,
  );
  const clothY = 1.73 + shaftLift;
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
  const drawCloth = createRaidWagonStreamer(scene, staff, clothY);
  place(
    MeshBuilder.CreateCylinder(
      'commander staff band',
      { diameter: 0.101, height: 0.04, tessellation: 7 },
      scene,
    ),
    staff,
    1.84 + shaftLift,
    focus,
  );
  const fallback = place(
    MeshBuilder.CreateCylinder(
      'commander loading silhouette',
      { diameterTop: 0.77, diameterBottom: 0.52, height: 1.58, tessellation: 7 },
      scene,
    ),
    hips,
    0.08,
    cloth,
  );
  const fallbackMask = place(
    MeshBuilder.CreateBox('commander mask', { width: 1.15, height: 1.06, depth: 0.13 }, scene),
    head,
    maskMountY,
    lacquer,
  );
  fallbackMask.position.z = -0.27;

  async function load(source: string | ArrayBufferView = sourceModel) {
    const model = await LoadAssetContainerAsync(source, scene, { pluginExtension: '.glb' });
    try {
      if (scene.isDisposed) return [];
      const parts = new Map(model.meshes.map((mesh) => [mesh.name, mesh]));
      const specs = [
        { name: 'Shaman1', parent: hips, material: cloth },
        { name: 'Object031', parent: head, material: hide },
        { name: 'Object031', parent: head, material: hide, mirror: true },
        { name: 'Object029', parent: casting, material: hide },
        { name: 'Object029', parent: free, material: hide, mirror: true },
        { name: 'Object030', parent: rider, material: cloth },
        { name: 'Object030', parent: rider, material: cloth, mirror: true },
      ] as const;
      // Validate the whole set before changing the visible rig.
      const originals = specs.map(({ name }) => {
        const mesh = parts.get(name);
        if (!(mesh instanceof Mesh) || !mesh.getTotalVertices())
          throw new Error('Witch doctor is missing ' + name);
        return mesh;
      });
      // Use the supplied local transforms, face the pursuers and offset into each bind pivot.
      const meshes = specs.map(({ name, parent, material, ...side }, i) => {
        const mirror = 'mirror' in side;
        const source = originals[i]!;
        const authored = Matrix.Compose(
          source.scaling,
          source.rotationQuaternion ?? Quaternion.Identity(),
          source.position,
        );
        const handedness = Matrix.Scaling(
          mirror ? -sourceUnit : sourceUnit,
          sourceUnit,
          -sourceUnit,
        );
        const shape = VertexData.ExtractFromMesh(source, true, true).transform(
          authored.multiply(handedness),
        );
        const pivot = pivots.get(parent)!;
        if (name === 'Object029') extendArm(shape, pivot);
        if (name === 'Object030') bendLeg(shape, mirror ? -1 : 1);
        const mesh = place(
          new Mesh(name + (mirror ? ' reflected' : ' restored'), scene),
          parent,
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
        return mesh;
      });
      fallback.setEnabled(false);
      return meshes;
    } finally {
      model.dispose();
    }
  }

  async function loadMask(source: string | ArrayBufferView = raidModelUrl(maskModel)) {
    const model = await LoadAssetContainerAsync(source, scene, { pluginExtension: '.glb' });
    try {
      if (scene.isDisposed) throw new Error('Raid scene disposed');
      const carrier = model.meshes[0]!;
      const meshes = model.meshes.filter(
        (mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() > 0,
      );
      if (!meshes.length) throw new Error('Commander mask needs a mesh');
      model.addAllToScene();
      carrier.name = 'commander carved mask';
      carrier.parent = head;
      carrier.position.y = maskMountY;
      for (const mesh of meshes) mesh.isPickable = false;
      fallbackMask.setEnabled(false);
      return meshes;
    } catch (error) {
      model.dispose();
      throw error;
    }
  }

  function draw(
    tick: number,
    counter: RaidCounter | null,
    {
      reducedMotion = false,
      idleTick = tick,
      hitAge = Infinity,
    }: {
      readonly reducedMotion?: boolean;
      readonly idleTick?: number;
      readonly hitAge?: number;
    } = {},
  ) {
    const timing = counter && RAID_COUNTERS[counter.kind];
    const windup = counter?.windupTicks ?? timing?.windup ?? 0;
    const recovery = Math.min(gesture.recoveryTicks, counter?.activeTicks ?? timing?.active ?? 1);
    let wind = 0;
    let strike = 0;
    let color: readonly [number, number, number] = RAID_LIGHTNING_ART.straight.core;
    for (const cast of counter?.casts ?? []) {
      const age = tick - cast.startsAt;
      if (age < 0) break;
      const toImpact = windup - age;
      const swing = ease(1 - toImpact / gesture.swingTicks);
      const recoil = swing * (1 - ease(-toImpact / recovery));
      const rise = ease(1 - toImpact / Math.min(windup, gesture.anticipationTicks)) * (1 - swing);
      if (Math.max(rise, recoil) > Math.max(wind, strike))
        color = cast.green ? RAID_LIGHTNING_ART.zigzag.core : RAID_LIGHTNING_ART.straight.core;
      wind = Math.max(wind, rise);
      strike = Math.max(strike, recoil);
    }
    wind *= 1 - strike;
    const motion = reducedMotion ? 0.68 : 1;
    const low = counter?.kind === 'low';
    const idle = reducedMotion ? 0 : 1 - 0.75 * Math.max(wind, strike);
    const breath = Math.sin((tau * idleTick) / gesture.breathTicks) * idle;
    const sway = Math.sin((tau * idleTick) / gesture.swayTicks) * idle;
    const flinch =
      ease(1 - hitAge / gesture.hitRecoilTicks) * (1 - Math.max(wind, strike)) * motion;
    const crouch = proportions.crouch + strike * (low ? 0.12 : 0.025) * motion;
    hips.position.set(0.035 * sway, hipY - crouch + 0.032 * breath, -0.04 - 0.1 * strike * motion);
    hips.rotation.set(
      -0.34 + 0.045 * breath + (0.1 * wind - (low ? 0.27 : 0.08) * strike) * motion + 0.18 * flinch,
      0.075 * sway + (0.16 * wind - 0.14 * strike) * motion,
      0.065 * sway - 0.11 * flinch,
    );
    head.rotation.set(
      0.16 - 0.035 * breath + (0.1 * strike - 0.06 * wind) * motion,
      -0.08 * sway,
      0.035 * sway,
    );
    casting.rotation.set(
      0.31 + (0.22 * wind + (low ? 0.27 : 0.16) * strike) * motion,
      0,
      -0.16 + 0.05 * breath + (0.29 * wind + (low ? -0.035 : 0.73) * strike) * motion,
    );
    // Drive the staff's incline in wagon space while its handle stays attached to the hand.
    Quaternion.FromEulerVectorToRef(hips.rotation, torsoRotation);
    Quaternion.FromEulerVectorToRef(casting.rotation, armRotation);
    torsoRotation.multiplyInPlace(armRotation).conjugateInPlace();
    Quaternion.RotationYawPitchRollToRef(
      0,
      0.1 + 0.038 * sway - (0.07 * wind + (low ? 0.37 : -0.09) * strike) * motion,
      0.15 - (0.12 * wind + (low ? 0.2 : -0.13) * strike) * motion,
      staffOrientation,
    );
    torsoRotation.multiplyToRef(staffOrientation, staff.rotationQuaternion!);
    free.rotation.set(
      0.23 + 0.065 * sway + (0.31 * wind + (low ? 0.57 : 0.39) * strike) * motion,
      0,
      0.22 - (0.11 * wind + 0.27 * strike) * motion,
    );
    drawCloth(idleTick, reducedMotion);
    const light = 0.04 + 0.32 * wind + 0.78 * strike;
    focus.emissiveColor.set(color[0] * light, color[1] * light, color[2] * light);
  }
  draw(0, null);
  return {
    draw,
    load,
    loadMask,
    scale: riderScale,
    casters: [fallback, fallbackMask, shaft],
  };
}
