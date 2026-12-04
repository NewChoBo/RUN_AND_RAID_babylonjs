import type {
  Draw,
  NodeFrame,
  PoseLayer,
  ShapeDraw,
  StaticFrame,
} from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelSpec, StaticSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { versionedModelUrl } from '#content/characters/catalogs/model-url.ts';
import { arenaTexture } from '#content/raid/catalogs/texture-url.ts';
import { RAID_ELECTRIC_GRID, raidElectricRowZ } from '#game/raid/arena/raid-boss.ts';
import { wagonHeading } from '#game/raid/arena/wagon.ts';
import { WAGON_BODY } from '#game/structures/wagon.ts';
import { raidRoadTravel } from '#game/raid/movement/runner-motion.ts';
import { RAID_HZ, RAID_PARAPET, RAID_ROAD_WIDTH } from '#game/raid/raid-rules.ts';
import { activeTeamCall } from '#game/raid/raid-view.ts';
import type { MotionClips } from '../actors/combat-motion.ts';
import {
  composeRotations,
  pitchRotation,
  rollRotation,
  rotatePoint,
  turnOf,
  yawRotation,
  type Rotation,
} from '../rendering/turn.ts';
import type { RaidPresentationFrame } from './raid-presentation.ts';
import { raidRoadGridZ } from './raid-road-grid.ts';

/**
 * The raid course as statics and primitives, for a driver that has no arena of its own: the
 * road, its parapets and cliffs, a plain wagon, the boss's lightning cells and the team ping.
 */

const ROAD = 'road';
const PARAPET = 'parapet';
const CLIFFS = 'cliffs';
const roadRows = 55;
const parapetStep = 7;
const cliffStep = 16;

export function raidArenaStatics(): StaticSpec[] {
  const tile = RAID_ELECTRIC_GRID.depth;
  const railCentre = RAID_ROAD_WIDTH / 2 + RAID_PARAPET.centreOffset;
  const parapet: { position: Vec3; yaw: number; size: Vec3 }[] = [];
  for (let index = -11; index <= 14; index++)
    for (const x of [-railCentre, railCentre]) {
      parapet.push({
        position: { x, y: 0.32, z: index * parapetStep + parapetStep / 2 },
        yaw: 0,
        size: { x: 0.35, y: 0.33, z: parapetStep / 2 },
      });
      parapet.push({
        position: { x, y: 0.63, z: index * parapetStep },
        yaw: 0,
        size: { x: RAID_PARAPET.postCapWidth / 2, y: 0.635, z: 0.575 },
      });
    }
  const cliffs: { position: Vec3; yaw: number; size: Vec3 }[] = [];
  for (const side of [-1, 1])
    for (let index = -4; index <= 8; index++)
      cliffs.push({
        position: { x: side * (20 + Math.cos(index * 1.91) * 3), y: -7, z: index * cliffStep },
        yaw: -index * 0.74,
        size: { x: 10, y: 11 + 5 * Math.sin(index * 1.23 - side), z: 14 },
      });
  return [
    {
      kind: 'ground',
      id: ROAD,
      size: RAID_ROAD_WIDTH,
      length: roadRows * tile,
      y: 0,
      subdivisions: 1,
      color: '#beb6a1',
      texture: {
        url: arenaTexture('cobblestone_floor_001_diff_1k.webp'),
        asset: 'cobblestone',
        repeat: RAID_ROAD_WIDTH / tile,
      },
      receiveShadows: true,
    },
    { kind: 'instances', id: PARAPET, mesh: 'box', color: '#989386', items: parapet },
    { kind: 'instances', id: CLIFFS, mesh: 'rock', color: '#6d7972', items: cliffs },
  ];
}

/** Where the repeating road pieces are while the course scrolls past the formation. */
export function raidArenaPlaces(focusZ: number, roadTick: number): StaticFrame[] {
  const origin = -raidRoadTravel(roadTick);
  const along = (id: string, z: number): StaticFrame => ({ id, offset: { x: 0, y: 0, z } });
  return [
    along(ROAD, raidRoadGridZ(focusZ, raidElectricRowZ(0, roadTick), RAID_ELECTRIC_GRID.depth)),
    along(PARAPET, raidRoadGridZ(focusZ, origin, parapetStep)),
    along(CLIFFS, raidRoadGridZ(focusZ, origin, cliffStep)),
  ];
}

/** The rider of the plain wagon. A driver with its own wagon loads its own. */
export const RAID_COMMANDER_MODEL = 'raid.commander';
export const raidCommanderModel = (): ModelSpec => ({
  id: RAID_COMMANDER_MODEL,
  url: versionedModelUrl('./assets/raid/characters/base/models/base-witchdoctor.glb'),
  asset: 'base-witchdoctor',
  scale: 0.02 * 0.74,
});
/** The node id of the rider. Runner nodes use their slots. */
export const RAID_COMMANDER_NODE = 1000;

const wood = '#5b3423';
const struckWood = '#a2573d';
const trim = '#b59354';
const cloth = '#78353f';
const wheelRadius = 0.74;
const riderSeat = { x: 0, y: 1.3, z: -0.2 };

type WagonFrame = Pick<
  RaidPresentationFrame,
  | 'view'
  | 'wagon'
  | 'roadTick'
  | 'subtick'
  | 'wreckTicks'
  | 'reducedMotion'
  | 'wagonHitAge'
  | 'wagonActive'
>;

function wagonRotation({ roadTick, wreckTicks }: WagonFrame) {
  return composeRotations(
    yawRotation(wagonHeading(roadTick)),
    rollRotation(-Math.min(1, (wreckTicks ?? 0) / 34) * 0.42),
  );
}

/** A plain wagon of boxes and wheels. `rider` adds a stand-in for the commander. */
export function raidWagonDraws(frame: WagonFrame, rider: boolean): Draw[] {
  if (!frame.wagonActive) return [];
  const { wagon, roadTick, reducedMotion, wagonHitAge } = frame;
  const body = wagonRotation(frame);
  const planks = wagonHitAge < 3 ? struckWood : wood;
  const draws: Draw[] = [];
  function part(
    shape: ShapeDraw['shape'],
    color: string,
    at: Vec3,
    size: Vec3,
    rotation: Rotation = body,
  ) {
    const offset = rotatePoint(body, at);
    draws.push({
      kind: 'shape',
      shape,
      center: { x: wagon.x + offset.x, y: offset.y, z: wagon.z + offset.z },
      size,
      ...turnOf(rotation),
      ink: { color, opacity: 1 },
    });
  }
  const width = WAGON_BODY.halfWidth * 2;
  const depth = WAGON_BODY.halfDepth * 2;
  part('box', planks, { x: 0, y: 1.05, z: 0 }, { x: width - 0.45, y: 0.5, z: depth });
  for (const x of [-1.35, 1.35])
    part('box', planks, { x, y: 1.52, z: 0 }, { x: 0.21, y: 0.72, z: depth });
  for (const z of [-depth / 2, depth / 2])
    part('box', planks, { x: 0, y: 1.52, z }, { x: width - 0.45, y: 0.72, z: 0.25 });
  part('box', trim, { x: 0, y: 1.96, z: depth / 2 }, { x: width - 0.36, y: 0.12, z: 0.24 });
  part('box', planks, { x: 0, y: 2.37, z: 0.72 }, { x: 0.13, y: 2.3, z: 0.13 });
  part('box', cloth, { x: 0, y: 3.15, z: 0.71 }, { x: 1.3, y: 0.66, z: 0.06 });
  const spin = composeRotations(
    body,
    pitchRotation(reducedMotion ? 0 : raidRoadTravel(roadTick) / wheelRadius),
  );
  const rim = composeRotations(spin, rollRotation(Math.PI / 2));
  for (const x of [-1.55, 1.55])
    for (const z of [-1.12, 1.12]) {
      const hub = { x, y: 0.75, z };
      part('cylinder', trim, hub, { x: 2 * wheelRadius, y: 0.24, z: 2 * wheelRadius }, rim);
      part('box', planks, hub, { x: 0.32, y: 1.35, z: 0.15 }, spin);
      part('box', planks, hub, { x: 0.32, y: 0.15, z: 1.35 }, spin);
    }
  if (rider) part('box', cloth, { x: 0, y: 2.25, z: -0.2 }, { x: 0.75, y: 1.8, z: 0.52 });
  return draws;
}

/** The commander on the plain wagon, once its model has loaded. */
export function raidCommanderNode(frame: WagonFrame, clips: MotionClips): NodeFrame | undefined {
  if (!frame.wagonActive) return;
  const { view, wagon, roadTick, subtick } = frame;
  const body = wagonRotation(frame);
  const seat = rotatePoint(body, riderSeat);
  const clip = view.hazard && clips.has('pulse') ? 'pulse' : 'idle';
  const pose: PoseLayer[] = clips.has(clip)
    ? [
        {
          clip,
          seconds:
            clip === 'idle'
              ? roadTick / RAID_HZ
              : (view.tick - view.hazard!.startedAt + subtick) / RAID_HZ,
          loop: clip === 'idle',
          weight: 1,
        },
      ]
    : [];
  return {
    id: RAID_COMMANDER_NODE,
    model: RAID_COMMANDER_MODEL,
    visible: true,
    position: { x: wagon.x + seat.x, y: seat.y, z: wagon.z + seat.z },
    ...turnOf(body),
    pose,
  };
}

/** The boss's lightning: a tile on each marked cell and a bolt where one strikes. */
export function raidHazardDraws({
  view,
  reducedMotion,
}: Pick<RaidPresentationFrame, 'view' | 'reducedMotion'>): Draw[] {
  const draws: Draw[] = [];
  const { width, depth } = RAID_ELECTRIC_GRID;
  for (const cell of view.hazard?.cells ?? []) {
    const striking = cell.phase === 'impact';
    draws.push({
      kind: 'polyline',
      points: [
        { x: cell.x, y: 0.042, z: cell.z - depth / 2 },
        { x: cell.x, y: 0.042, z: cell.z + depth / 2 },
      ],
      closed: false,
      width,
      ink: {
        color: striking ? '#d9faff' : cell.green ? '#98ef48' : '#f5a12b',
        opacity: striking ? 0.85 : 0.38,
      },
    });
    if (!striking || reducedMotion) continue;
    const lean = Math.sin(cell.column + view.tick * 1.7) * 0.11;
    const reach = { x: Math.sin(lean) * 2.9, y: Math.cos(lean) * 2.9 };
    draws.push({
      kind: 'beam',
      from: { x: cell.x - reach.x, y: 2.9 - reach.y, z: cell.z },
      to: { x: cell.x + reach.x, y: 2.9 + reach.y, z: cell.z },
      width: 0.25,
      ink: { color: '#cfffef', opacity: 0.7 },
    });
  }
  return draws;
}

/** A mark over the target the local team has called. */
export function raidPingDraws({
  view,
  player,
  wagon,
}: Pick<RaidPresentationFrame, 'view' | 'player' | 'wagon'>): Draw[] {
  const call = activeTeamCall(view, player.team);
  if (!call || !('target' in call)) return [];
  const runner = call.target === 'wagon' ? undefined : view.runners[call.target];
  const target = call.target === 'wagon' ? wagon : runner;
  if (!target) return [];
  return [
    {
      kind: 'shape',
      shape: 'box',
      center: { x: target.x, y: runner ? 3 : 4.3, z: target.z },
      size: { x: 0.18, y: 0.6, z: 0.18 },
      yaw: 0,
      surface: 'flat',
      ink: { color: '#faff72', opacity: 1 },
    },
  ];
}
