import { threeX, threeYaw } from '@run-and-raid/engine-driver-three/game-coordinates.ts';
import {
  BoxGeometry,
  Box3,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  TextureLoader,
  RepeatWrapping,
  DirectionalLight,
  type Scene,
} from 'three';
import { RAID_HZ, RAID_PARAPET, RAID_ROAD_WIDTH } from '#game/raid/raid-rules.ts';
import { RAID_ELECTRIC_GRID, raidElectricRowZ } from '#game/raid/arena/raid-boss.ts';
import { WAGON_BODY, wagonHeading } from '#game/raid/arena/wagon.ts';
import { raidRoadTravel } from '#game/raid/movement/runner-motion.ts';
import { activeTeamCall } from '#game/raid/raid-view.ts';
import { arenaTexture } from '#content/raid/catalogs/texture-url.ts';
import { versionedModelUrl } from '#content/characters/catalogs/model-url.ts';
import { RAID_COURSE_LIGHTING } from '#content/raid/arena/course-lighting.ts';
import { raidPavementJoints, raidRoadGridZ } from '#presentation/raid/raid-road-grid.ts';
import type { RaidPresentationFrame } from '#presentation/raid/raid-presentation.ts';
import { loadActorModel } from '../actors/actor-model.ts';

export function createRaidArena(scene: Scene, signal: AbortSignal) {
  const lighting = RAID_COURSE_LIGHTING;
  scene.background = new Color('#82b8de');
  const fog = new Fog(
    new Color(...lighting.fog.color),
    lighting.fog.startMetres,
    lighting.fog.endMetres,
  );
  scene.fog = fog;
  scene.add(
    new HemisphereLight(
      new Color(...lighting.fill.color),
      new Color(...lighting.fill.ground),
      1.65,
    ),
  );
  const sun = new DirectionalLight(new Color(...lighting.sun.color), 2);
  sun.position.set(-16, 26, -12);
  scene.add(sun);

  const paving = new TextureLoader().load(arenaTexture('cobblestone_floor_001_diff_1k.webp'));
  const roadRows = 55;
  const roadLength = roadRows * RAID_ELECTRIC_GRID.depth;
  const textureRepeat = RAID_ELECTRIC_GRID.depth;
  paving.colorSpace = SRGBColorSpace;
  paving.wrapS = paving.wrapT = RepeatWrapping;
  paving.repeat.set(RAID_ROAD_WIDTH / textureRepeat, roadLength / textureRepeat);
  const stone = new MeshStandardMaterial({ color: '#989386', roughness: 1 });
  const roadMaterial = new MeshStandardMaterial({ color: '#beb6a1', map: paving, roughness: 1 });
  const wood = new MeshStandardMaterial({ color: '#5b3423', roughness: 0.9 });
  const trim = new MeshStandardMaterial({ color: '#b59354', metalness: 0.45, roughness: 0.42 });
  const cloth = new MeshStandardMaterial({ color: '#78353f', side: DoubleSide });
  const road = new Mesh(
    new PlaneGeometry(RAID_ROAD_WIDTH, roadLength).rotateX(-Math.PI / 2),
    roadMaterial,
  );
  const joints = new BufferGeometry();
  joints.setAttribute(
    'position',
    new Float32BufferAttribute(
      raidPavementJoints(roadRows).flatMap(([x1, z1, x2, z2]) => [
        threeX(x1),
        0.012,
        z1,
        threeX(x2),
        0.012,
        z2,
      ]),
      3,
    ),
  );
  const jointsMaterial = new LineBasicMaterial({
    color: '#594a36',
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  road.add(new LineSegments(joints, jointsMaterial));
  scene.add(road);
  const boxGeometry = new BoxGeometry();
  function box(
    parent: Group,
    material: MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const mesh = new Mesh(boxGeometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  const rail = new Group();
  scene.add(rail);
  const step = 7;
  const railCentre = RAID_ROAD_WIDTH / 2 + RAID_PARAPET.centreOffset;
  for (let i = -11; i <= 14; i++) {
    for (const x of [-railCentre, railCentre]) {
      box(rail, stone, x, 0.32, i * step + step / 2, 0.7, 0.66, step);
      box(rail, stone, x, 0.63, i * step, RAID_PARAPET.postCapWidth, 1.27, 1.15);
    }
  }
  const cliffs = new Group();
  const rock = new DodecahedronGeometry(1, 1);
  const rockMaterial = new MeshStandardMaterial({ color: '#6d7972', roughness: 1 });
  scene.add(cliffs);
  for (const side of [-1, 1]) {
    for (let index = -4; index <= 8; index++) {
      const cliff = new Mesh(rock, rockMaterial);
      cliff.position.set(side * (20 + Math.cos(index * 1.91) * 3), -7, index * 16);
      cliff.scale.set(10, 11 + 5 * Math.sin(index * 1.23 + side), 14);
      cliff.rotation.y = index * 0.74;
      cliffs.add(cliff);
    }
  }
  const wagon = new Group();
  scene.add(wagon);
  const width = WAGON_BODY.halfWidth * 2;
  const depth = WAGON_BODY.halfDepth * 2;
  box(wagon, wood, 0, 1.05, 0, width - 0.45, 0.5, depth);
  for (const x of [-1.35, 1.35]) box(wagon, wood, x, 1.52, 0, 0.21, 0.72, depth);
  for (const z of [-depth / 2, depth / 2]) box(wagon, wood, 0, 1.52, z, width - 0.45, 0.72, 0.25);
  box(wagon, trim, 0, 1.96, depth / 2, width - 0.36, 0.12, 0.24);
  box(wagon, wood, 0, 2.37, 0.72, 0.13, 2.3, 0.13);
  box(wagon, cloth, 0, 3.15, 0.71, 1.3, 0.66, 0.06);
  const wheelGeometry = new CylinderGeometry(0.74, 0.74, 0.24, 18).rotateZ(Math.PI / 2);
  const wheels = [-1.55, 1.55].flatMap((x) =>
    [-1.12, 1.12].map((z) => {
      const wheel = new Group();
      wheel.position.set(x, 0.75, z);
      wheel.add(new Mesh(wheelGeometry, trim));
      box(wheel, wood, 0, 0, 0, 0.32, 1.35, 0.15);
      box(wheel, wood, 0, 0, 0, 0.32, 0.15, 1.35);
      wagon.add(wheel);
      return wheel;
    }),
  );
  const commander = box(wagon, cloth, 0, 2.25, -0.2, 0.75, 1.8, 0.52);
  let commanderModel: Awaited<ReturnType<typeof loadActorModel>> | undefined;
  void loadActorModel(
    versionedModelUrl('./assets/raid/characters/base/models/base-witchdoctor.glb'),
    0.02 * 0.74,
    signal,
  )
    .then((model) => {
      commanderModel = model;
      const bounds = new Box3().setFromObject(model.root);
      model.root.position.set(
        -(bounds.min.x + bounds.max.x) / 2,
        1.3,
        -0.2 - (bounds.min.z + bounds.max.z) / 2,
      );
      wagon.add(model.root);
      commander.visible = false;
    })
    .catch(() => {});
  const tile = new PlaneGeometry(RAID_ELECTRIC_GRID.width, RAID_ELECTRIC_GRID.depth).rotateX(
    -Math.PI / 2,
  );
  const cellMeshes: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];
  const boltGeometry = new CylinderGeometry(0.08, 0.17, 5.8, 5);
  const boltMaterial = new MeshBasicMaterial({
    color: '#cfffef',
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  const bolts: Mesh[] = [];
  const pingMaterial = new MeshBasicMaterial({ color: '#faff72', depthWrite: false });
  const ping = new Mesh(boxGeometry, pingMaterial);
  ping.scale.set(0.18, 0.6, 0.18);
  scene.add(ping);
  signal.addEventListener(
    'abort',
    () => {
      paving.dispose();
      for (const mesh of cellMeshes) mesh.material.dispose();
      for (const geometry of [
        road.geometry,
        joints,
        boxGeometry,
        wheelGeometry,
        tile,
        boltGeometry,
        rock,
      ])
        geometry.dispose();
      for (const material of [
        stone,
        roadMaterial,
        jointsMaterial,
        wood,
        trim,
        cloth,
        pingMaterial,
        boltMaterial,
        rockMaterial,
      ])
        material.dispose();
    },
    { once: true },
  );

  return function draw({
    view,
    roadTick,
    subtick,
    player,
    focus,
    wagon: center,
    wagonActive,
    wreckTicks,
    reducedMotion,
    wagonHitAge,
    fogOffset,
  }: Pick<
    RaidPresentationFrame,
    | 'view'
    | 'roadTick'
    | 'subtick'
    | 'player'
    | 'focus'
    | 'wagon'
    | 'wagonActive'
    | 'wreckTicks'
    | 'reducedMotion'
    | 'wagonHitAge'
    | 'fogOffset'
  >) {
    const travel = raidRoadTravel(roadTick);
    const origin = -travel;
    const focusZ = focus.z;
    road.position.z = raidRoadGridZ(focusZ, raidElectricRowZ(0, roadTick), textureRepeat);
    rail.position.z = raidRoadGridZ(focusZ, origin, step);
    cliffs.position.z = raidRoadGridZ(focusZ, origin, 16);
    fog.near = lighting.fog.startMetres + fogOffset;
    fog.far = lighting.fog.endMetres + fogOffset;
    wagon.visible = wagonActive;
    wagon.position.set(threeX(center.x), 0, center.z);
    wagon.rotation.set(
      0,
      threeYaw(wagonHeading(roadTick)),
      Math.min(1, (wreckTicks ?? 0) / 34) * 0.42,
    );
    if (!reducedMotion) for (const wheel of wheels) wheel.rotation.x = travel / 0.74;
    wood.emissive.set(wagonHitAge < 3 ? '#47231a' : '#000');
    if (commanderModel) {
      const clip = view.hazard && commanderModel.motion.has('pulse') ? 'pulse' : 'idle';
      // A take the model lacks leaves the pose it shows.
      if (commanderModel.motion.has(clip))
        commanderModel.pose([
          {
            clip,
            seconds:
              clip === 'idle'
                ? roadTick / RAID_HZ
                : (view.tick - view.hazard!.startedAt + subtick) / RAID_HZ,
            loop: clip === 'idle',
            weight: 1,
          },
        ]);
    }
    const cells = view.hazard?.cells ?? [];
    let boltCount = 0;
    for (const [index, cell] of cells.entries()) {
      let mesh = cellMeshes[index];
      if (!mesh) {
        mesh = new Mesh(tile, new MeshBasicMaterial({ transparent: true, depthWrite: false }));
        cellMeshes[index] = mesh;
        scene.add(mesh);
      }
      mesh.visible = true;
      mesh.position.set(threeX(cell.x), 0.042, cell.z);
      mesh.material.color.set(
        cell.phase === 'impact' ? '#d9faff' : cell.green ? '#98ef48' : '#f5a12b',
      );
      mesh.material.opacity = cell.phase === 'impact' ? 0.85 : 0.38;
      if (cell.phase === 'impact' && !reducedMotion) {
        let bolt = bolts[boltCount];
        if (!bolt) {
          bolt = new Mesh(boltGeometry, boltMaterial);
          bolts[boltCount] = bolt;
          scene.add(bolt);
        }
        bolt.visible = true;
        bolt.position.set(threeX(cell.x), 2.9, cell.z);
        bolt.rotation.z = Math.sin(cell.column + view.tick * 1.7) * 0.11;
        boltCount++;
      }
    }
    for (let index = cells.length; index < cellMeshes.length; index++)
      cellMeshes[index]!.visible = false;
    for (let index = boltCount; index < bolts.length; index++) bolts[index]!.visible = false;
    const call = activeTeamCall(view, player.team);
    const target =
      call && 'target' in call
        ? call.target === 'wagon'
          ? center
          : view.runners[call.target]
        : undefined;
    ping.visible = !!target;
    if (target) ping.position.set(threeX(target.x), 'hero' in target ? 3 : 4.3, target.z);
  };
}
