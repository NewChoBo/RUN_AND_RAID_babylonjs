import type { NodeFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { versionedModelUrl } from '#content/characters/catalogs/model-url.ts';
import { RAID_LIGHTNING_ART } from '#content/raid/arena/boss-lightning-art.ts';
import { RAID_ARENA_SCENERY } from '#content/raid/arena/scenery.ts';
import {
  RAID_WAGON_PARTS,
  RAID_WAGON_RIG,
  type RaidWagonPart,
} from '#content/raid/arena/wagon-rig.ts';
import { RAID_COUNTERS, type RaidCounter } from '#game/raid/arena/raid-boss.ts';
import { wagonHeading } from '#game/raid/arena/wagon.ts';
import { raidRoadTravel } from '#game/raid/movement/runner-motion.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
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

/**
 * The siege wagon and its commander as baked parts (tools/assets/raid-arena/wagon-pieces.ts). The
 * scene works out where each part hangs, so every driver draws the same wagon: the suspension's
 * jolts, the wheels' roll, the commander's gestures and the breakup when the wagon is destroyed.
 */
const { chassisY, deckHeight, commanderZ, wheelRadius, halfTrack, axleZ, standard } =
  RAID_WAGON_RIG;
const rider = RAID_WAGON_RIG.commander;

const modelOf = (part: RaidWagonPart) => 'raid.wagon.' + part;
/** Wheels on each side share a model. */
const doubled: ReadonlySet<RaidWagonPart> = new Set(['wheel-left', 'wheel-right']);

/** The models of the wagon's parts. */
export const raidWagonModels = (): ModelSpec[] =>
  RAID_WAGON_PARTS.map((part) => ({
    id: modelOf(part),
    url: versionedModelUrl(`${RAID_ARENA_SCENERY.models}raid-wagon-${part}.glb`),
    asset: 'raid-wagon-' + part,
    scale: 1,
    keepOrigin: true,
    ...(doubled.has(part) && { instances: 2 }),
  }));

/** How high above the road a mark over the wagon floats: over the commander's head. */
export const raidWagonMarkerHeight = deckHeight + 3.4 * rider.scale;

/** Node ids of the wagon's parts. Runner nodes use their slots and the scenery starts at 2000. */
const WAGON_NODE = 1000;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const tau = Math.PI * 2;

/** A node's rotation as Euler angles about X, Y and Z, turned in the order a node turns. */
const euler = (x: number, y: number, z: number) =>
  composeRotations(yawRotation(y), pitchRotation(x), rollRotation(z));

/** Where a joint is in the world, and the scale its children's offsets take. */
interface Joint {
  readonly position: Vec3;
  readonly rotation: Rotation;
  readonly scale: number;
}

/** A joint hung from `parent` at `offset`, turned by `rotation` and scaled by `scale`. */
function hang(parent: Joint, offset: Vec3, rotation?: Rotation, scale = 1): Joint {
  const { x, y, z } = rotatePoint(parent.rotation, offset);
  const s = parent.scale;
  return {
    position: {
      x: parent.position.x + x * s,
      y: parent.position.y + y * s,
      z: parent.position.z + z * s,
    },
    rotation: rotation ? composeRotations(parent.rotation, rotation) : parent.rotation,
    scale: s * scale,
  };
}

function roadJolt(distance: number) {
  const wave = Math.cos(distance * 3.25 + 0.4 * Math.sin(distance * 0.92));
  return Math.max(0, (wave + 0.12) / 1.12) ** 2 * 0.058;
}

const gesture = {
  anticipationTicks: 22,
  swingTicks: 5,
  recoveryTicks: 15,
  breathTicks: 57,
  swayTicks: 72,
  hitRecoilTicks: 9,
} as const;

/** sRGB hex of a colour whose channels run from 0 to 1. */
const hex = (rgb: readonly number[]) =>
  '#' +
  rgb
    .map((channel) =>
      Math.round(clamp01(channel) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

/** The commander's joints on its seat, and how bright the band of its staff glows. */
function commanderJoints(
  seat: Joint,
  tick: number,
  counter: RaidCounter | null,
  reducedMotion: boolean,
  idleTick: number,
  hitAge: number,
) {
  const timing = counter && RAID_COUNTERS[counter.kind];
  const windup = counter?.windupTicks ?? timing?.windup ?? 0;
  const recovery = Math.min(gesture.recoveryTicks, counter?.activeTicks ?? timing?.active ?? 1);
  let wind = 0;
  let strike = 0;
  let color: readonly number[] = RAID_LIGHTNING_ART.straight.core;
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
  const flinch = ease(1 - hitAge / gesture.hitRecoilTicks) * (1 - Math.max(wind, strike)) * motion;
  const crouch = rider.crouch + strike * (low ? 0.12 : 0.025) * motion;
  const body = hang(seat, { x: 0, y: 0, z: 0 }, undefined, rider.scale);
  const hips = hang(
    body,
    {
      x: 0.035 * sway,
      y: rider.hipY - crouch + 0.032 * breath,
      z: -0.04 - 0.1 * strike * motion,
    },
    euler(
      -0.34 + 0.045 * breath + (0.1 * wind - (low ? 0.27 : 0.08) * strike) * motion + 0.18 * flinch,
      0.075 * sway + (0.16 * wind - 0.14 * strike) * motion,
      0.065 * sway - 0.11 * flinch,
    ),
  );
  const head = hang(
    hips,
    rider.head,
    euler(
      0.16 - 0.035 * breath + (0.1 * strike - 0.06 * wind) * motion,
      -0.08 * sway,
      0.035 * sway,
    ),
  );
  const { shoulder, grip } = rider;
  const casting = hang(
    hips,
    shoulder,
    euler(
      0.31 + (0.22 * wind + (low ? 0.27 : 0.16) * strike) * motion,
      0,
      -0.16 + 0.05 * breath + (0.29 * wind + (low ? -0.035 : 0.73) * strike) * motion,
    ),
  );
  const free = hang(
    hips,
    { ...shoulder, x: -shoulder.x },
    euler(
      0.23 + 0.065 * sway + (0.31 * wind + (low ? 0.57 : 0.39) * strike) * motion,
      0,
      0.22 - (0.11 * wind + 0.27 * strike) * motion,
    ),
  );
  // The staff's incline is set on the seat while its handle stays in the hand.
  const held = hang(casting, {
    x: grip.x * rider.armSpan,
    y: grip.y * rider.armDrop,
    z: grip.z,
  });
  const staff: Joint = {
    ...held,
    rotation: composeRotations(
      body.rotation,
      euler(
        0.1 + 0.038 * sway - (0.07 * wind + (low ? 0.37 : -0.09) * strike) * motion,
        0,
        0.15 - (0.12 * wind + (low ? 0.2 : -0.13) * strike) * motion,
      ),
    ),
  };
  const light = 0.04 + 0.32 * wind + 0.78 * strike;
  return {
    body,
    hips,
    head,
    casting,
    free,
    staff,
    glow: { color: hex(color), amount: clamp01(light) },
  };
}

type WagonFrame = Pick<
  RaidPresentationFrame,
  | 'view'
  | 'wagon'
  | 'roadTick'
  | 'frameTick'
  | 'wagonHitAge'
  | 'wreckTicks'
  | 'reducedMotion'
  | 'waitingSeconds'
  | 'wagonActive'
>;

/** The wagon's parts for a frame, or none while the wagon is off the course. */
export function raidWagonNodes(frame: WagonFrame): NodeFrame[] {
  if (!frame.wagonActive) return [];
  const { view, wagon, roadTick, frameTick, wagonHitAge, wreckTicks, reducedMotion } = frame;
  const wrecked = wreckTicks !== undefined;
  const flash = Math.max(0, 1 - wagonHitAge / 3) * (reducedMotion ? 0.22 : 0.65);
  const nodes: NodeFrame[] = [];
  function show(part: RaidWagonPart, at: Joint, overlay?: { color: string; amount: number }) {
    const shown =
      overlay && overlay.amount > flash
        ? overlay
        : flash > 0 && { color: '#ffffff', amount: flash };
    nodes.push({
      id: WAGON_NODE + nodes.length,
      model: modelOf(part),
      visible: true,
      position: at.position,
      ...turnOf(at.rotation),
      ...(shown && { flash: shown }),
    });
  }

  const yaw = wagonHeading(roadTick);
  const heading: Joint = {
    position: { x: wagon.x, y: 0, z: wagon.z },
    rotation: yawRotation(yaw),
    scale: 1,
  };
  const travel = raidRoadTravel(roadTick);
  const front = reducedMotion ? 0 : roadJolt(travel + axleZ);
  const rear = reducedMotion ? 0 : roadJolt(travel - axleZ);
  const suspension = hang(
    heading,
    { x: 0, y: (front + rear) * 0.63, z: 0 },
    euler((rear - front) * 0.38, 0, reducedMotion ? 0 : Math.sin(travel * 2.12) * 0.012),
  );

  // The breakup, sampled from the verdict, so skipped frames land where they would have.
  const seconds = (wreckTicks ?? 0) / RAID_HZ;
  const progress = (duration: number, delay = 0) => clamp01((seconds - delay) / duration);
  const tip = progress(0.85);
  const drop = tip * tip * (3 - 2 * tip);
  const chassis = hang(
    suspension,
    { x: -0.25 * drop, y: chassisY - 0.38 * drop, z: 0.28 * drop },
    euler(-0.09 * drop, -0.11 * drop, 0.24 * drop + 0.13 * Math.sin(Math.PI * tip)),
  );
  const slide = progress(1.08, 0.08);
  const arc = Math.sin(Math.PI * slide);
  const cargo = hang(
    suspension,
    { x: 1.55 * slide, y: deckHeight - 1.1 * slide + 0.6 * arc, z: -2.24 * slide },
    euler(-0.09 * slide, 0.64 * slide, -0.32 * slide - 0.23 * arc),
  );
  const fall = progress(1.2);
  const seat = hang(
    suspension,
    {
      x: -2.8 * fall,
      y: deckHeight - 0.95 * fall + 0.64 * Math.sin(Math.PI * fall),
      z: commanderZ - 1.58 * fall,
    },
    euler(-0.12 * fall, -0.56 * fall, 1.36 * fall),
  );
  show('chassis', chassis);
  show('cargo', cargo);

  const flutterTick = wrecked ? roadTick : frameTick;
  const flutter = reducedMotion ? 0 : flutterTick * 0.17;
  show(
    'banner',
    hang(
      cargo,
      { x: standard.x, y: 0, z: standard.z },
      euler(0, Math.PI + 0.12 * Math.sin(flutter), 0),
    ),
  );

  for (const side of [-1, 1])
    for (const z of [-axleZ, axleZ]) {
      // The near-side wheel rolls clear; the others settle against the frame.
      const throwDistance = side > 0 && z < 0 ? 2.25 : z < 0 ? 0.82 : 0.43;
      const flight = progress(0.86 + 0.3 * throwDistance, 0.07);
      const thrown = flight * (2 - flight);
      const lean = (z < 0 ? 1.34 : 0.63) * thrown;
      const carrier = hang(
        heading,
        {
          x: side * (halfTrack + throwDistance * thrown),
          y:
            wheelRadius * Math.cos(lean) +
            0.105 * Math.sin(lean) +
            throwDistance * 0.21 * Math.sin(Math.PI * flight),
          z: z + (z < 0 ? -0.67 : 0.21) * throwDistance * thrown,
        },
        euler(0, -side * thrown * 0.35, side * lean),
      );
      // The outside wheels cover more distance as the body turns.
      const roll = (travel - side * halfTrack * yaw + throwDistance * thrown) / wheelRadius;
      show(
        side < 0 ? 'wheel-left' : 'wheel-right',
        hang(carrier, { x: 0, y: 0, z: 0 }, pitchRotation(roll)),
      );
    }

  const { waitingSeconds } = frame;
  const idleTick = wrecked
    ? roadTick
    : waitingSeconds === undefined
      ? frameTick
      : waitingSeconds * RAID_HZ;
  const joints = commanderJoints(
    seat,
    wrecked ? roadTick : frameTick,
    view.hazard,
    reducedMotion,
    idleTick,
    wagonHitAge - (wrecked ? frameTick - roadTick : 0),
  );
  show('legs', joints.body);
  show('body', joints.hips);
  show('head', joints.head);
  show('arm-staff', joints.casting);
  show('arm-free', joints.free);
  show('staff', joints.staff);
  show('staff-band', joints.staff, joints.glow);
  const clothFlutter = reducedMotion ? 0 : idleTick * 0.17;
  show(
    'staff-cloth',
    hang(joints.staff, { x: 0, y: 0, z: 0 }, yawRotation(0.15 * Math.sin(clothFlutter))),
  );
  return nodes;
}
