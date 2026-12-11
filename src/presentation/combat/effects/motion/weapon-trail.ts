import type { ShapeDraw, TrailDraw, TrailRow } from '@run-and-raid/engine-core/contract/frame.ts';
import type { BoneEdge } from '@run-and-raid/engine-core/contract/report.ts';
import type { EdgeRequest } from '@run-and-raid/engine-core/contract/stage.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { heroFx, weaponTrailLook } from '#content/combat/hero-fx/catalog.ts';
import type { SwordStroke, WeaponTrailStyle } from '#content/combat/hero-fx/types.ts';
import type { CombatAction, CombatantView } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { clamp, smoothstep } from '../../../../shared/math.ts';
import { swordStroke, trailBrushRoughness } from './sword-stroke.ts';
import { swordStrokePixels } from './sword-stroke-mask.ts';
import { createSpinTrail } from './spin-trail.ts';
import { empoweredBladeDraws } from './empowered-blade.ts';
import { heroShoulderBones } from '../../../actors/hero-rig.ts';

type Spin = NonNullable<CombatantView['spin']>;
/** What a hero's weapon is swinging: an action it plays, or a spin it keeps up. */
export type WeaponSwing = CombatAction | Spin;

/**
 * How long a trail stays, as a share of its stroke's tail, and how bright it is. The full tail and
 * brightness when not given.
 */
export interface TrailLook {
  readonly length: number;
  readonly brightness: number;
}
/** The trail as play shows it: short and faint. */
export const playTrailLook: TrailLook = weaponTrailLook;

/** What a frame builder asks of the stage that draws its frames. */
export interface WeaponTrailHost {
  /**
   * Where points in a bone's own space stood in the last presented frame, in world space.
   * Undefined when the stage cannot reach the bone.
   */
  bonePoints(node: number, bone: string, points: readonly Vec3[]): Vec3[] | undefined;
  /** Whether swung weapons leave trails: a device setting, read every frame. */
  enabled(): boolean;
}

/** A hero shown by a node, whose weapon may leave a trail this frame. */
export interface WeaponTrailWearer {
  /** The node that shows the hero's model. */
  readonly node: number;
  readonly hero: HeroId;
  /** The edges the stage measured on the hero's model, from `ModelReport.edges`. */
  readonly edges: ModelEdges;
  /** What the weapon swings. Nothing leaves no trail. */
  readonly cue: WeaponSwing | undefined;
  /** Where the hero's feet are drawn. A jump of more than a metre starts the trail over. */
  readonly origin: Vec3;
  /** Whether the hero is empowered, which can paint its strokes differently. */
  readonly empowered: boolean;
}

type ModelEdges = Readonly<Record<string, BoneEdge>> | undefined;

/** The edges a hero model asks the stage to measure: the weapons of its trail style. */
export function weaponTrailEdges(hero: HeroId): EdgeRequest[] | undefined {
  const style = heroFx(hero)?.weaponTrail;
  return style?.bones.map((bone) => ({
    bone,
    axis: style.axis,
    innerFraction: style.innerFraction,
  }));
}

/** Whether a hero's weapon leaves a trail on a model with these measured edges. */
export function hasWeaponTrail(hero: HeroId, edges: ModelEdges) {
  return !!heroFx(hero)?.weaponTrail?.bones.some((bone) => edges?.[bone]);
}

const historySize = 12;
const subdivisions = 4;
// A swing of about eight ticks uses the whole length of the brush mask once.
const strokeTurnsPerTick = 0.12;
/** Edge colours, inner then outer, sRGB. */
const inks = {
  steel: ['#a8ccff', '#f2faff'],
  sunlight: ['#ffb852', '#fff2ba'],
} as const satisfies Record<WeaponTrailStyle['ink'], readonly [string, string]>;
/** A painted stroke takes its colours from its ramp, over nearly white edges. */
const ivory = ['#fffcf2', '#fffceb'] as const;

type Point = { x: number; y: number; z: number };
const point = (): Point => ({ x: 0, y: 0, z: 0 });
const copy = (to: Point, from: Vec3) => {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
};
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const distanceSquared = (a: Vec3, b: Vec3) =>
  (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
/** `to` = (a - b) * scale. */
function difference(to: Point, a: Vec3, b: Vec3, scale = 1) {
  to.x = (a.x - b.x) * scale;
  to.y = (a.y - b.y) * scale;
  to.z = (a.z - b.z) * scale;
}
function cross(to: Point, a: Vec3, b: Vec3) {
  const x = a.y * b.z - a.z * b.y;
  const y = a.z * b.x - a.x * b.z;
  const z = a.x * b.y - a.y * b.x;
  to.x = x;
  to.y = y;
  to.z = z;
}
function scale(to: Point, by: number) {
  to.x *= by;
  to.y *= by;
  to.z *= by;
}

interface EdgeSample {
  readonly point: Point;
  readonly tangent: Point;
}
interface Sample {
  at: number;
  readonly base: EdgeSample;
  readonly tip: EdgeSample;
  /** The tip from the hero's feet, so running alone does not light the trail. */
  readonly relativeTip: Point;
  readonly direction: Point;
  strength: number;
}

// Velocities point from newer to older poses. At a stop or reversal, end the arc at the knot.
function updateTangent(
  newer: EdgeSample,
  current: EdgeSample,
  older: EdgeSample,
  before: number,
  after: number,
  rotating: boolean,
  outgoing: Point,
) {
  const { point: at, tangent } = current;
  if (!before) {
    difference(tangent, older.point, at, after ? 1 / after : 0);
    return;
  }
  difference(tangent, at, newer.point, 1 / before);
  if (!after) return;
  difference(outgoing, older.point, at, 1 / after);
  const turn = dot(tangent, outgoing);
  const incomingSpeed = length(tangent),
    outgoingSpeed = length(outgoing);
  if (!incomingSpeed || !outgoingSpeed || (turn <= 0 && !rotating)) {
    scale(tangent, 0);
    return;
  }
  tangent.x = tangent.x / incomingSpeed + outgoing.x / outgoingSpeed;
  tangent.y = tangent.y / incomingSpeed + outgoing.y / outgoingSpeed;
  tangent.z = tangent.z / incomingSpeed + outgoing.z / outgoingSpeed;
  const speed = Math.min(incomingSpeed, outgoingSpeed);
  if (rotating) {
    // A fast continuous sweep can turn past 90 degrees between frames. Fade its
    // tangent towards zero near a U-turn, where the intervening path is ambiguous.
    const alignment = turn / (incomingSpeed * outgoingSpeed);
    const turnWeight = clamp(8 * (1 + alignment), 0, 1);
    const reach = length(tangent);
    scale(tangent, reach ? (speed * turnWeight) / reach : 0);
  } else scale(tangent, 0.5 * speed);
}

/** Cubic Hermite through both measured positions with their shared tangents. */
function curvePoint(start: EdgeSample, end: EdgeSample, t: number, ticks: number): Point {
  const blend = smoothstep(t);
  const depart = ticks * t * (1 - t) * (1 - t);
  const arrive = -ticks * t * t * (1 - t);
  const { point: a, tangent: va } = start,
    { point: b, tangent: vb } = end;
  return {
    x: a.x + (b.x - a.x) * blend + va.x * depart + vb.x * arrive,
    y: a.y + (b.y - a.y) * blend + va.y * depart + vb.y * arrive,
    z: a.z + (b.z - a.z) * blend + va.z * depart + vb.z * arrive,
  };
}

const ramps = new WeakMap<SwordStroke, NonNullable<TrailDraw['ramp']>>();
/** The colour ramp a stroke paints across the trail. */
function strokeRamp(stroke: SwordStroke) {
  let made = ramps.get(stroke);
  if (!made) {
    const { width, rgba } = swordStrokePixels(stroke);
    made = { key: stroke.name, width, rgba };
    ramps.set(stroke, made);
  }
  return made;
}

/**
 * The trail of one weapon bone. It keeps the edge as the stage posed it in earlier frames: each
 * frame adds the pose the last presented frame showed, at that frame's time, and the stage puts
 * the pose of the frame being drawn in front of it.
 */
function createRibbon(hero: HeroId, style: WeaponTrailStyle, bone: string, edge: BoneEdge) {
  const samples: Sample[] = Array.from({ length: historySize }, () => ({
    at: 0,
    base: { point: point(), tangent: point() },
    tip: { point: point(), tangent: point() },
    relativeTip: point(),
    direction: point(),
    strength: 0,
  }));
  const outgoing = point();
  const turnIn = point(),
    turnOut = point();
  const local = [edge.inner, edge.tip];
  let count = 0;
  let lastCue: number | Spin | undefined;
  let started = 0;
  /**
   * The frame last built for this trail: the pose the stage reports next is that frame's. Cleared
   * when the trail starts over, so a pose of an earlier swing or place is never kept.
   */
  let shown: { at: number; origin: Vec3 } | undefined;

  function reset() {
    count = 0;
    lastCue = undefined;
    shown = undefined;
  }

  return {
    reset,
    frame(
      host: WeaponTrailHost,
      node: number,
      cue: WeaponSwing,
      now: number,
      origin: Vec3,
      empowered: boolean,
      look: TrailLook,
    ): TrailDraw | undefined {
      const id = 'id' in cue ? cue.id : cue;
      const stroke = swordStroke(hero, cue.skill, empowered);
      const lifetime = (stroke?.tail ?? 4) * look.length;
      if (id !== lastCue || (shown && now < shown.at)) {
        reset();
        started = 'tick' in cue && Number.isFinite(cue.tick) ? cue.tick : now;
      }
      lastCue = id;
      const posed = shown;
      shown = { at: now, origin };
      const clipAge = now - started;
      const envelope = stroke?.window
        ? Math.max(0, Math.min(1, clipAge - stroke.window[0], (stroke.window[1] - clipAge) / 2))
        : 1;
      if (!envelope) {
        count = 0;
        shown = undefined;
        return;
      }
      if (posed && (!count || posed.at > samples[0]!.at)) {
        const points = host.bonePoints(node, bone, local);
        if (points) {
          // Do not bridge a long gap between frames.
          if (count && posed.at - samples[0]!.at >= lifetime) count = 0;
          // Keep the newest pose live; retain history at most every half combat tick.
          if (count <= 1 || samples[0]!.at - samples[1]!.at >= 0.5 - 1e-6) {
            samples.unshift(samples.pop()!);
            count = Math.min(count + 1, historySize);
          }
          const head = samples[0]!;
          head.at = posed.at;
          copy(head.base.point, points[0]!);
          copy(head.tip.point, points[1]!);
          difference(head.relativeTip, head.tip.point, posed.origin);
          difference(head.direction, head.tip.point, head.base.point);
          const reach = length(head.direction);
          scale(head.direction, reach ? 1 / reach : 0);
        }
      }
      if (count < 2) return;
      for (let i = 0; i < count; i++) {
        const newer = samples[Math.max(0, i - 1)]!;
        const s = samples[i]!;
        const older = samples[Math.min(i + 1, count - 1)]!;
        const before = newer.at - s.at,
          after = s.at - older.at;
        cross(turnIn, newer.direction, s.direction);
        cross(turnOut, s.direction, older.direction);
        // Both orientation changes must be substantial and about a common axis.
        const rotating = dot(turnIn, turnOut) > 0.1;
        updateTangent(newer.base, s.base, older.base, before, after, rotating, outgoing);
        updateTangent(newer.tip, s.tip, older.tip, before, after, rotating, outgoing);
        const speed = Math.sqrt(distanceSquared(s.relativeTip, older.relativeTip));
        s.strength = Math.min(1, Math.max(0, (speed / Math.max(0.01, after) - 0.04) / 0.16));
      }
      const rows: TrailRow[] = [];
      let visible = false;
      for (let i = 0; i + 1 < count; i++) {
        const a = samples[i]!,
          b = samples[i + 1]!,
          ticks = a.at - b.at;
        const end = Math.min(1, (lifetime - (now - a.at)) / ticks);
        for (let step = i ? 1 : 0; step <= subdivisions; step++) {
          const t = Math.min(step / subdivisions, end);
          const inner = curvePoint(a.base, b.base, t, ticks);
          const outer = curvePoint(a.tip, b.tip, t, ticks);
          const age = now - a.at + t * ticks;
          if (stroke?.extension) {
            // A fresh edge still touches the blade. Open the departing crescent along that
            // pose's blade direction, not around the actor's centre.
            const spread = stroke.extension * Math.min(1, age / 2);
            outer.x += (outer.x - inner.x) * spread;
            outer.y += (outer.y - inner.y) * spread;
            outer.z += (outer.z - inner.z) * spread;
          }
          const alpha =
            look.brightness *
            Math.max(0, 1 - age / lifetime) *
            (a.strength + (b.strength - a.strength) * t);
          visible ||= alpha > 0;
          rows.push({ inner, outer, alpha, along: (now - age) * strokeTurnsPerTick });
          if (t === end) break;
        }
        if (now - b.at >= lifetime) break;
      }
      if (!visible) return;
      const [innerColor, outerColor] = stroke ? ivory : inks[style.ink];
      return {
        kind: 'trail',
        rows,
        head: {
          socket: { node, bone },
          inner: edge.inner,
          outer: edge.tip,
          alpha: look.brightness * samples[0]!.strength,
          along: now * strokeTurnsPerTick,
        },
        innerColor,
        outerColor,
        innerOpacity: stroke ? envelope : 0.12,
        outerOpacity: stroke ? envelope : 0.88,
        roughness: trailBrushRoughness(hero),
        ...(stroke && { ramp: strokeRamp(stroke) }),
      };
    },
  };
}

/** Whether a swing leaves the ordinary trail. A spin of the style's own spin skill does not. */
function leavesTrail(style: WeaponTrailStyle, cue: WeaponSwing | undefined): cue is WeaponSwing {
  if (!cue) return false;
  if ('remaining' in cue) return cue.skill !== style.spinSkill;
  return (
    cue.skill === 'basic' ||
    !!style.skills?.includes(cue.skill) ||
    (!!cue.phase && !!style.phases?.includes(cue.phase))
  );
}

/** The last weapon of the style the model has: what a spin trail and an empowered blade follow. */
function lastWeapon(style: WeaponTrailStyle, edges: ModelEdges) {
  let weapon: { bone: string; edge: BoneEdge } | undefined;
  for (const bone of style.bones) {
    const edge = edges?.[bone];
    if (edge) weapon = { bone, edge };
  }
  return weapon;
}

/**
 * What heroes' own weapons show as they swing, as draws: the trails they leave, the wide trail of
 * a spin that sweeps round its hero, and the blade of light an empowered weapon grows. The stage
 * measures each weapon on the hero's model (`weaponTrailEdges`) and reports where it was posed;
 * the history, timing and look are kept here, frame to frame. A hero left out of a frame loses its
 * trail.
 */
export function createWeaponTrails(host: WeaponTrailHost, look: TrailLook = playTrailLook) {
  const worn = new Map<
    number,
    {
      hero: HeroId;
      edges: ModelEdges;
      ribbons: ReturnType<typeof createRibbon>[];
      spin: ReturnType<typeof createSpinTrail> | undefined;
      weapon: ReturnType<typeof lastWeapon>;
      origin: Vec3 | undefined;
    }
  >();
  const bonePoints: WeaponTrailHost['bonePoints'] = (node, bone, points) =>
    host.bonePoints(node, bone, points);

  /** Every draw of this frame. `now` is the match clock in ticks, with the part of a tick drawn. */
  return (wearers: readonly WeaponTrailWearer[], now: number): (TrailDraw | ShapeDraw)[] => {
    const draws: (TrailDraw | ShapeDraw)[] = [];
    const enabled = host.enabled();
    const seen = new Set<number>();
    for (const { node, hero, edges, cue, origin, empowered } of wearers) {
      const profile = heroFx(hero);
      const style = profile?.weaponTrail;
      if (!style) continue;
      seen.add(node);
      let wear = worn.get(node);
      if (wear?.hero !== hero || wear.edges !== edges) {
        const weapon = lastWeapon(style, edges);
        wear = {
          hero,
          edges,
          origin: undefined,
          weapon,
          ribbons: style.bones.flatMap((bone) => {
            const edge = edges?.[bone];
            return edge ? [createRibbon(hero, style, bone, edge)] : [];
          }),
          spin:
            style.spinTrail &&
            weapon &&
            createSpinTrail(
              style.spinTrail,
              node,
              weapon.bone,
              weapon.edge,
              trailBrushRoughness(hero),
            ),
        };
        worn.set(node, wear);
      }
      // A knockback or pull can move the hero at once between two frames.
      const moved = !!wear.origin && distanceSquared(wear.origin, origin) > 1;
      wear.origin = origin;
      const swinging = enabled && leavesTrail(style, cue);
      for (const ribbon of wear.ribbons) {
        if (!swinging || moved) ribbon.reset();
        if (!swinging) continue;
        const draw = ribbon.frame(host, node, cue, now, origin, empowered, look);
        if (draw) draws.push(draw);
      }
      const spinning = enabled && !!cue && 'remaining' in cue && cue.skill === style.spinSkill;
      if (wear.spin && (!spinning || moved)) wear.spin.reset();
      if (wear.spin && spinning) draws.push(...wear.spin.frame(bonePoints, cue, now, origin));
      // The empowered blade shows what the hero can do; only the trails can be turned off.
      if (empowered && profile.unboundBlade && wear.weapon)
        draws.push(
          ...empoweredBladeDraws(
            profile.unboundBlade,
            node,
            wear.weapon.bone,
            wear.weapon.edge,
            now,
          ),
        );
    }
    for (const node of worn.keys()) if (!seen.has(node)) worn.delete(node);
    return draws;
  };
}

/**
 * Where the shoulders of the hero a node shows stood in the last presented frame, left then
 * right, or none when the stage cannot reach them.
 */
export function heroShoulders(
  host: Pick<WeaponTrailHost, 'bonePoints'>,
  node: number,
): readonly [Vec3, Vec3] | undefined {
  const origin = [{ x: 0, y: 0, z: 0 }];
  const [left] = host.bonePoints(node, heroShoulderBones[0], origin) ?? [];
  const [right] = host.bonePoints(node, heroShoulderBones[1], origin) ?? [];
  return left && right ? [left, right] : undefined;
}
