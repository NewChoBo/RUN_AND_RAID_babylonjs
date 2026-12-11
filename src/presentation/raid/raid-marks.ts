import type { Draw, Ink } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { raidCorpsePose } from '#game/raid/movement/runner-motion.ts';
import { WAGON } from '#game/raid/raid-rules.ts';
import { activeTeamCall, type RaidMovementPing } from '#game/raid/raid-view.ts';
import type { RaidPresentationFrame } from './raid-presentation.ts';
import { raidRunnerGroundRing } from './raid-runner-presentation.ts';

/**
 * The raid's team marks as shared draws: the arrows at the local runner's feet that point at the
 * others, the arrow on the road a movement call lays down, and the blade over a called target.
 * Each is a flat polygon, so each is drawn as ribbons whose `offsets` give the half width.
 */

type MarkFrame = Pick<
  RaidPresentationFrame,
  'view' | 'match' | 'positions' | 'slot' | 'subtick' | 'waitingSeconds' | 'wagon' | 'camera'
>;

/** A spot on the ground in game metres. */
type GroundPoint = Readonly<{ x: number; z: number }>;

/** The arrows start at the outside of the foot ring. */
const bearingRadius = (raidRunnerGroundRing.outerDiameter - raidRunnerGroundRing.bandWidth) / 2;
const bearing = { headLength: 0.24, halfWidth: 0.115, allyScale: 1.28, height: 0.085 } as const;
const bearingInk = {
  ally: { color: '#a5ed31', opacity: 1 },
  rival: { color: '#fa3026', opacity: 1 },
} as const satisfies Record<string, Ink>;

/** Arrows around the local runner, one at each other runner it may see. */
export function raidBearingDraws({
  view,
  match,
  positions,
  slot,
  subtick,
  waitingSeconds,
}: Omit<MarkFrame, 'wagon' | 'camera'>): Draw[] {
  if (waitingSeconds !== undefined || match.result) return [];
  const local = view.combatants[slot];
  if (!local) return [];
  const origin = raidCorpsePose(local, subtick) ?? positions[slot]!;
  const allies: Draw[] = [];
  const rivals: Draw[] = [];
  for (const target of view.combatants) {
    if (!target || target.slot === slot) continue;
    const friendly = target.team === local.team;
    if (!friendly && (target.heroView.concealedUntil ?? 0) > view.tick) continue;
    const point = raidCorpsePose(target, subtick) ?? positions[target.slot]!;
    const dx = point.x - origin.x;
    const dz = point.z - origin.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.001) continue;
    const [ux, uz] = [dx / distance, dz / distance];
    const scale = friendly ? bearing.allyScale : 1;
    const base = { x: origin.x + bearingRadius * ux, z: origin.z + bearingRadius * uz };
    const length = bearing.headLength * scale;
    const half = bearing.halfWidth * scale;
    // Allies are drawn first so a rival's arrow stays on top where they overlap.
    (friendly ? allies : rivals).push(
      wedge(
        { x: base.x, y: bearing.height, z: base.z },
        { x: base.x + length * ux, y: bearing.height, z: base.z + length * uz },
        { x: uz * half, y: 0, z: -ux * half },
        friendly ? bearingInk.ally : bearingInk.rival,
      ),
    );
  }
  return [...allies, ...rivals];
}

/** A triangle from its base, with `side` from the base's middle to a corner, to its tip. */
function wedge(base: Vec3, tip: Vec3, side: Vec3, ink: Ink): Draw {
  return {
    kind: 'polyline',
    points: [base, tip],
    offsets: [side, { x: side.x * 1e-3, y: 0, z: side.z * 1e-3 }],
    closed: false,
    width: 0,
    ink,
  };
}

const arrowColor = '#ffb72f';
const arrowHeight = 0.035;
// GM guide #1034 shows the forward shaft extending from the foreground to the centre chevron.
const advance = { length: 14, tipZ: WAGON.z - 2, widthScale: 1 } as const;
// Keep the rearward point in sight even from the front of the formation.
const retreat = { length: 5, tailZ: WAGON.z - 1.3, widthScale: 0.95 } as const;
/**
 * The road arrow: a shaft that fades into the road, a detached chevron and the head. Each part is
 * [fraction of the length, half width] along its middle, with the part's opacity.
 */
const arrowShaft = [
  [0, 0.32],
  [0.175, 0.41],
  [0.35, 0.5],
  [0.525, 0.58],
  [0.7, 0.67],
] as const;
const arrowShaftHalfWidth = 1.35;
const arrowChevron = { from: 0.7, to: 0.88, halfWidth: 1.9, opacity: 0.8 } as const;
/** The head is a bent band: its middle line and how far the band reaches from it, by point. */
const arrowHead = {
  points: [
    [-2.4, 0.81],
    [0, 0.96],
    [2.4, 0.81],
  ],
  reach: [0.03, 0.04, 0.03],
  opacity: 0.9,
} as const;

/** The arrow a movement call lays along the middle of the road. */
export function raidPingArrowDraws(movement: RaidMovementPing | undefined): Draw[] {
  if (!movement) return [];
  const forward = movement === 'advance';
  const { length, widthScale } = forward ? advance : retreat;
  const start = forward ? advance.tipZ - advance.length : retreat.tailZ;
  const sign = forward ? 1 : -1;
  // Turned around for a retreat, so the arrow's right side lies on the road's left.
  const at = (x: number, along: number): Vec3 => ({
    x: sign * x * widthScale,
    y: arrowHeight,
    z: start + sign * along * length,
  });
  const across = (half: number): Vec3 => ({ x: half * widthScale, y: 0, z: 0 });
  const ink = (opacity: number): Ink => ({ color: arrowColor, opacity });
  const draws: Draw[] = [];
  for (let index = 0; index < arrowShaft.length - 1; index++) {
    const [from, fade] = arrowShaft[index]!;
    const [to, next] = arrowShaft[index + 1]!;
    draws.push({
      kind: 'polyline',
      points: [at(0, from), at(0, to)],
      offsets: [across(arrowShaftHalfWidth), across(arrowShaftHalfWidth)],
      closed: false,
      width: 0,
      ink: ink((fade + next) / 2),
    });
  }
  draws.push(
    wedge(
      at(0, arrowChevron.from),
      at(0, arrowChevron.to),
      across(arrowChevron.halfWidth),
      ink(arrowChevron.opacity),
    ),
  );
  draws.push({
    kind: 'polyline',
    points: arrowHead.points.map(([x, along]) => at(x, along)),
    offsets: arrowHead.reach.map((reach) => ({ x: 0, y: 0, z: sign * reach * length })),
    closed: false,
    width: 0,
    ink: ink(arrowHead.opacity),
  });
  return draws;
}

/**
 * The blade over a called target, from Swift's footage: a dark edge around a blade that grades
 * from orange-red at the guard to gold at the tip. Each part is symmetric about the blade's
 * middle: [height, half width] pairs up the blade, in metres before `bladeScale`.
 */
const bladeScale = 1.65;
const bladeEdge = [
  [
    [0, 0],
    [0.22, 0.105],
    [0.79, 0.115],
  ],
  [
    [0.78, 0.055],
    [1.02, 0.055],
  ],
  [
    [1, 0.08],
    [1.08, 0.055],
  ],
  [
    [0.76, 0.18],
    [0.83, 0.17],
  ],
] as const;
const bladeGold = [
  [
    [0.035, 0],
    [0.23, 0.084],
    [0.5, 0.087],
    [0.78, 0.09],
  ],
  [
    [0.81, 0.033],
    [1.03, 0.033],
  ],
  [
    [1.015, 0.052],
    [1.055, 0.036],
  ],
  [
    [0.778, 0.157],
    [0.814, 0.147],
  ],
] as const;
const bladeEdgeColor = '#1a0600';
/** The gold at a height up the blade. */
const goldAt = (height: number) =>
  '#ff' +
  Math.round(255 * Math.max(0, 0.77 - 0.64 * height))
    .toString(16)
    .padStart(2, '0') +
  '00';

/** The blade standing with its tip at `tip`, facing the camera. */
function bladeDraws(tip: Vec3, camera: MarkFrame['camera']): Draw[] {
  const dx = camera.look.x - camera.eye.x;
  const dy = camera.look.y - camera.eye.y;
  const dz = camera.look.z - camera.eye.z;
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.atan2(-dy, Math.hypot(dx, dz));
  const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const up = {
    x: -Math.sin(pitch) * Math.sin(yaw),
    y: Math.cos(pitch),
    z: -Math.sin(pitch) * Math.cos(yaw),
  };
  const length = Math.hypot(dx, dy, dz) || 1;
  const toward = { x: -dx / length, y: -dy / length, z: -dz / length };
  const point = (height: number, lift: number): Vec3 => ({
    x: tip.x + bladeScale * height * up.x + lift * toward.x,
    y: tip.y + bladeScale * height * up.y + lift * toward.y,
    z: tip.z + bladeScale * height * up.z + lift * toward.z,
  });
  const side = (half: number): Vec3 => ({
    x: bladeScale * half * right.x,
    y: 0,
    z: bladeScale * half * right.z,
  });
  const part = (
    profile: readonly (readonly [number, number])[],
    lift: number,
    color: (height: number) => string,
  ): Draw[] =>
    profile.slice(1).map(([height, half], index) => {
      const [low, lowHalf] = profile[index]!;
      return {
        kind: 'polyline',
        points: [point(low, lift), point(height, lift)],
        offsets: [side(lowHalf), side(half)],
        closed: false,
        width: 0,
        ink: { color: color((low + height) / 2), opacity: 1 },
      };
    });
  return [
    ...bladeEdge.flatMap((profile) => part(profile, 0, () => bladeEdgeColor)),
    ...bladeGold.flatMap((profile) => part(profile, 0.02, goldAt)),
  ];
}

/** The road arrow of a movement call and the blade over a called target. */
export function raidPingDraws(
  { view, positions, slot, subtick, wagon, camera }: Omit<MarkFrame, 'match' | 'waitingSeconds'>,
  barHeight: (slot: number) => number,
  wagonMarkerHeight: number,
): Draw[] {
  const local = view.combatants[slot];
  if (!local) return [];
  const call = activeTeamCall(view, local.team);
  const draws = raidPingArrowDraws(call && 'movement' in call ? call.movement : undefined);
  const target = call && 'target' in call ? call.target : undefined;
  const runner = typeof target === 'number' ? view.combatants[target] : undefined;
  const point: GroundPoint | undefined =
    target === 'wagon'
      ? wagon
      : runner && !runner.respawn && (runner.heroView.concealedUntil ?? 0) <= view.tick
        ? positions[runner.slot]
        : undefined;
  if (!point) return draws;
  const height = runner
    ? barHeight(runner.slot) + combatantHeight(runner, subtick) + 0.85
    : wagonMarkerHeight;
  draws.push(...bladeDraws({ x: point.x, y: height, z: point.z }, camera));
  return draws;
}
