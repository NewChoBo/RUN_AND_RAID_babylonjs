import {
  Color3,
  Constants,
  Mesh,
  StandardMaterial,
  Vector3,
  VertexBuffer,
  VertexData,
  type AbstractMesh,
  type Bone,
} from '@babylonjs/core';
import type { CombatAction, CombatantView } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { heroFx, weaponTrailLook } from '#content/combat/hero-fx/catalog.ts';
import type { WeaponTrailStyle } from '#content/combat/hero-fx/types.ts';
import { clamp, smoothstep } from '../../../../shared/math.ts';
import {
  swordStroke,
  trailBrushRoughness,
} from '#presentation/combat/effects/motion/sword-stroke.ts';
import { brushMaskTexture } from './brush-mask.ts';
import { createSwordStrokeTexture } from './sword-strokes.ts';
import { createHammerSpinTrail } from './heroes/hammer/hammer-spin.ts';
import { createUnboundBlade } from './heroes/rildin/unbound-blade.ts';
import { devicePreferences } from '../../device/preferences.ts';

type Spin = NonNullable<CombatantView['spin']>;
export type WeaponSwing = CombatAction | Spin;
const historySize = 12;
/**
 * How long a trail stays, as a share of its stroke's tail, and how bright it is. The full tail and
 * brightness when not given.
 */
export interface TrailLook {
  readonly length: number;
  readonly brightness: number;
}
const fullTrail: TrailLook = { length: 1, brightness: 1 };
/** The trail as play shows it: short and faint. */
export const playTrailLook: TrailLook = weaponTrailLook;
const subdivisions = 4;
const rows = (historySize - 1) * subdivisions + 1;
// A swing of about eight ticks uses the whole length of the brush mask once.
const strokeTurnsPerTick = 0.12;
const steel = [0.66, 0.8, 1, 0, 0.95, 0.98, 1, 0];
const sunlight = [1, 0.72, 0.32, 0, 1, 0.95, 0.73, 0];
const ivory = [1, 0.99, 0.95, 0, 1, 0.99, 0.92, 0];
const trailInks = { steel, sunlight };

type EdgeSample = { point: Vector3; tangent: Vector3 };
const makeEdgeSample = (): EdgeSample => ({ point: Vector3.Zero(), tangent: Vector3.Zero() });

// Velocities point from newer to older poses. At a stop or reversal, end the arc at the knot.
function updateTangent(
  newer: EdgeSample,
  current: EdgeSample,
  older: EdgeSample,
  before: number,
  after: number,
  rotating: boolean,
  outgoing: Vector3,
) {
  const { point, tangent } = current;
  if (!before) {
    older.point.subtractToRef(point, tangent).scaleInPlace(after ? 1 / after : 0);
    return;
  }
  point.subtractToRef(newer.point, tangent).scaleInPlace(1 / before);
  if (!after) return;
  older.point.subtractToRef(point, outgoing).scaleInPlace(1 / after);
  const dot = Vector3.Dot(tangent, outgoing);
  const incomingSpeed = tangent.length(),
    outgoingSpeed = outgoing.length();
  if (!incomingSpeed || !outgoingSpeed || (dot <= 0 && !rotating)) {
    tangent.setAll(0);
    return;
  }
  tangent.scaleInPlace(1 / incomingSpeed).addInPlace(outgoing.scaleInPlace(1 / outgoingSpeed));
  const speed = Math.min(incomingSpeed, outgoingSpeed);
  if (rotating) {
    // A fast continuous sweep can turn past 90 degrees between frames. Fade its
    // tangent towards zero near a U-turn, where the intervening path is ambiguous.
    const alignment = dot / (incomingSpeed * outgoingSpeed);
    const turnWeight = clamp(8 * (1 + alignment), 0, 1);
    tangent.normalize().scaleInPlace(speed * turnWeight);
  } else tangent.scaleInPlace(0.5 * speed);
}

function writeCurvePoint(
  positions: Float32Array,
  offset: number,
  start: EdgeSample,
  end: EdgeSample,
  t: number,
  ticks: number,
) {
  // Cubic Hermite passes through both measured positions with their shared tangents.
  const blend = smoothstep(t);
  const depart = ticks * t * (1 - t) * (1 - t);
  const arrive = -ticks * t * t * (1 - t);
  const { point: a, tangent: va } = start,
    { point: b, tangent: vb } = end;
  positions[offset] = a.x + (b.x - a.x) * blend + va.x * depart + vb.x * arrive;
  positions[offset + 1] = a.y + (b.y - a.y) * blend + va.y * depart + vb.y * arrive;
  positions[offset + 2] = a.z + (b.z - a.z) * blend + va.z * depart + vb.z * arrive;
}

function weaponEdge(body: AbstractMesh, bone: Bone, axis: 'x' | 'z', innerFraction: number) {
  const node = bone.getTransformNode();
  const positions = body.getVerticesData(VertexBuffer.PositionKind);
  const joints = body.getVerticesData(VertexBuffer.MatricesIndicesKind);
  const weights = body.getVerticesData(VertexBuffer.MatricesWeightsKind);
  if (!node || !positions || !joints || !weights) return;
  // The weapon is merged into the skinned fighter. Use vertices rigidly bound to its
  // own prop, so a wider hammer head or a shorter blade follows the equipped skin.
  const vertices: Vector3[] = [];
  let tip: Vector3 | undefined;
  const inverseBind = bone.getAbsoluteInverseBindMatrix();
  const joint = bone.getIndex();
  for (let i = 0; i < positions.length / 3; i++) {
    if (joints[i * 4] !== joint || weights[i * 4]! < 0.99) continue;
    const point = Vector3.FromArray(positions, i * 3);
    Vector3.TransformCoordinatesToRef(point, inverseBind, point);
    vertices.push(point);
    if (!tip || point[axis] > tip[axis]) tip = point;
  }
  if (!tip || tip[axis] <= 0) return;
  const target = tip.scale(innerFraction);
  const inner = vertices.reduce((best, point) =>
    Vector3.DistanceSquared(target, point) < Vector3.DistanceSquared(target, best) ? point : best,
  );
  return { node, tip, inner };
}

function makeRibbon(
  body: AbstractMesh,
  hero: HeroId,
  style: WeaponTrailStyle,
  edge: NonNullable<ReturnType<typeof weaponEdge>>,
  look: TrailLook,
) {
  const scene = body.getScene();
  const mesh = new Mesh(hero + ' blade afterimage', scene);
  const material = new StandardMaterial(hero + ' afterimage light', scene);
  material.disableLighting = material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.emissiveColor = Color3.White();
  // The second UV set runs along the stroke and pins the brush mask to where each part of it
  // was laid, so the streaks stay behind the blade.
  material.opacityTexture = brushMaskTexture(scene, trailBrushRoughness(hero), 1);
  mesh.material = material;
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  mesh.setEnabled(false);

  const positions = new Float32Array(rows * 6);
  const colors = new Float32Array(rows * 8);
  const uvs = new Float32Array(rows * 4);
  const strokeUvs = new Float32Array(rows * 4);
  const inks = new Map<string, ReturnType<typeof createSwordStrokeTexture>>();
  let palette: number[] | undefined;
  const data = new VertexData();
  const indices: number[] = [];
  for (let i = 0; i < rows; i++) {
    uvs[i * 4 + 2] = 1;
    strokeUvs[i * 4 + 3] = 1;
    if (i) {
      const v = 2 * i;
      indices.push(v - 2, v - 1, v, v, v - 1, v + 1);
    }
  }
  data.indices = indices;
  data.positions = positions;
  data.colors = colors;
  data.uvs = uvs;
  data.uvs2 = strokeUvs;
  data.applyToMesh(mesh, true);
  // A stroke paints the trail with its own texture, which is a shader of its own. A hidden twin
  // wears that look, so the stage compiles it while the match loads.
  const firstStroke = heroStrokes(hero)[0];
  let twin: Mesh | undefined;
  if (firstStroke) {
    const texture = createSwordStrokeTexture(scene, firstStroke);
    inks.set(firstStroke.name, texture);
    const stroked = material.clone(hero + ' afterimage stroke');
    stroked.diffuseTexture = texture;
    stroked.alphaMode = Constants.ALPHA_ADD;
    stroked.useAlphaFromDiffuseTexture = true;
    twin = mesh.clone(hero + ' blade afterimage stroke');
    twin.material = stroked;
    twin.setEnabled(false);
  }

  const samples = Array.from({ length: historySize }, () => ({
    at: 0,
    base: makeEdgeSample(),
    tip: makeEdgeSample(),
    relativeTip: Vector3.Zero(),
    direction: Vector3.Zero(),
    strength: 0,
  }));
  const outgoing = Vector3.Zero();
  const turnIn = Vector3.Zero(),
    turnOut = Vector3.Zero();
  let count = 0,
    lastCue: number | Spin | undefined,
    started = 0;

  function hide() {
    count = 0;
    lastCue = undefined;
    mesh.setEnabled(false);
  }
  return {
    hide,
    dispose() {
      mesh.dispose();
      material.dispose();
      twin?.material?.dispose();
      twin?.dispose();
      for (const texture of inks.values()) texture.dispose();
    },
    draw(cue: WeaponSwing, now: number, origin: Vector3, empowered: boolean) {
      const id = 'id' in cue ? cue.id : cue;
      const stroke = swordStroke(hero, cue.skill, empowered);
      const lifetime = (stroke?.tail ?? 4) * look.length;
      const elapsed = now - samples[0]!.at;
      if (id !== lastCue || (count && (elapsed < 0 || elapsed >= lifetime))) {
        hide();
        started = 'tick' in cue && Number.isFinite(cue.tick) ? cue.tick : now;
      }
      lastCue = id;
      const clipAge = now - started;
      const envelope = stroke?.window
        ? Math.max(0, Math.min(1, clipAge - stroke.window[0], (stroke.window[1] - clipAge) / 2))
        : 1;
      if (!envelope) {
        count = 0;
        mesh.setEnabled(false);
        return;
      }
      if (count && !elapsed) return;
      if (stroke) {
        let texture = inks.get(stroke.name);
        if (!texture) {
          texture = createSwordStrokeTexture(scene, stroke);
          inks.set(stroke.name, texture);
        }
        material.diffuseTexture = texture;
        material.alphaMode = Constants.ALPHA_ADD;
        material.useAlphaFromDiffuseTexture = true;
      } else if (material.diffuseTexture) {
        material.diffuseTexture = null;
        material.alphaMode = Constants.ALPHA_COMBINE;
      }
      // Keep a live leading edge at 120Hz; retain history at most every half combat tick.
      if (count <= 1 || samples[0]!.at - samples[1]!.at >= 0.5 - 1e-6) {
        samples.unshift(samples.pop()!);
        count = Math.min(count + 1, historySize);
      }
      const head = samples[0]!,
        world = edge.node.computeWorldMatrix(true);
      head.at = now;
      Vector3.TransformCoordinatesToRef(edge.inner, world, head.base.point);
      Vector3.TransformCoordinatesToRef(edge.tip, world, head.tip.point);
      head.tip.point.subtractToRef(origin, head.relativeTip);
      head.tip.point.subtractToRef(head.base.point, head.direction).normalize();
      if (count < 2) return;
      const ink = stroke ? ivory : trailInks[style.ink];
      if (ink !== palette) {
        for (let i = 0; i < rows; i++) colors.set(ink, i * 8);
        palette = ink;
      }
      for (let i = 0; i < count; i++) {
        const newer = samples[Math.max(0, i - 1)]!;
        const s = samples[i]!;
        const older = samples[Math.min(i + 1, count - 1)]!;
        const before = newer.at - s.at,
          after = s.at - older.at;
        Vector3.CrossToRef(newer.direction, s.direction, turnIn);
        Vector3.CrossToRef(s.direction, older.direction, turnOut);
        // Both orientation changes must be substantial and about a common axis.
        const rotating = Vector3.Dot(turnIn, turnOut) > 0.1;
        updateTangent(newer.base, s.base, older.base, before, after, rotating, outgoing);
        updateTangent(newer.tip, s.tip, older.tip, before, after, rotating, outgoing);
        const speed = Vector3.Distance(s.relativeTip, older.relativeTip) / Math.max(0.01, after);
        s.strength = Math.min(1, Math.max(0, (speed - 0.04) / 0.16));
      }
      let row = 0,
        visible = false;
      for (let i = 0; i + 1 < count; i++) {
        const a = samples[i]!,
          b = samples[i + 1]!,
          ticks = a.at - b.at;
        const end = Math.min(1, (lifetime - (now - a.at)) / ticks);
        for (let step = i ? 1 : 0; step <= subdivisions; step++) {
          const t = Math.min(step / subdivisions, end);
          writeCurvePoint(positions, row * 6, a.base, b.base, t, ticks);
          writeCurvePoint(positions, row * 6 + 3, a.tip, b.tip, t, ticks);
          const age = now - a.at + t * ticks;
          strokeUvs[row * 4] = strokeUvs[row * 4 + 2] = (now - age) * strokeTurnsPerTick;
          if (stroke?.extension) {
            // At age zero the leading edge still touches the blade. Open the departing
            // crescent along that pose's blade direction, not around the actor's center.
            const spread = stroke.extension * Math.min(1, age / 2);
            for (let axis = 0; axis < 3; axis++) {
              const inner = positions[row * 6 + axis]!;
              const tip = row * 6 + 3 + axis;
              positions[tip] = positions[tip]! + (positions[tip]! - inner) * spread;
            }
          }
          const alpha =
            look.brightness *
            Math.max(0, 1 - age / lifetime) *
            (a.strength + (b.strength - a.strength) * t);
          colors[row * 8 + 3] = (stroke ? envelope : 0.12) * alpha;
          colors[row * 8 + 7] = (stroke ? envelope : 0.88) * alpha;
          visible ||= alpha > 0;
          row++;
          if (t === end) break;
        }
        if (now - b.at >= lifetime) break;
      }
      mesh.setEnabled(visible);
      if (!visible) return;
      // Collapse unused rows to the tail so an old stroke cannot extend the mesh bounds.
      for (; row < rows; row++) {
        positions.copyWithin(row * 6, (row - 1) * 6, row * 6);
        colors[row * 8 + 3] = colors[row * 8 + 7] = 0;
      }
      mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
      mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
      mesh.updateVerticesData(VertexBuffer.UV2Kind, strokeUvs);
    },
  };
}

/** Every stroke a hero's skills paint with. */
function heroStrokes(hero: HeroId) {
  const profile = heroFx(hero);
  const strokes = Object.values(profile?.skills ?? {}).map((skill) => skill?.swordStroke);
  return [...strokes, profile?.empoweredStroke].filter((stroke) => !!stroke);
}

/** Bind to the imported weapon, independently for each hand and equipped skin. */
export function createSwordAfterimage(
  hero: HeroId,
  meshes: readonly AbstractMesh[],
  look: TrailLook = fullTrail,
) {
  const profile = heroFx(hero);
  const style: WeaponTrailStyle | undefined = profile?.weaponTrail;
  if (!style) return;
  const body = meshes.find((m) => m.skeleton);
  if (!body?.skeleton) return;
  let spinWeapon: ReturnType<typeof weaponEdge>;
  let unboundWeapon: ReturnType<typeof weaponEdge>;
  const ribbons = body.skeleton.bones.flatMap((bone) => {
    if (!style.bones.includes(bone.name)) return [];
    const edge = weaponEdge(body, bone, style.axis, style.innerFraction);
    if (style.spinSkill !== undefined) spinWeapon = edge;
    if (profile?.unboundBlade) unboundWeapon = edge;
    return edge ? [makeRibbon(body, hero, style, edge, look)] : [];
  });
  if (!ribbons.length) return;
  const previousOrigin = Vector3.Zero();
  const spinTip = Vector3.Zero();
  // Made with the hero, so the stage compiles it while the match loads.
  let spinTrail = spinWeapon && createHammerSpinTrail(body.getScene(), trailBrushRoughness(hero));
  let unboundBlade: ReturnType<typeof createUnboundBlade> | undefined;
  function hideTrail() {
    for (const ribbon of ribbons) ribbon.hide();
    spinTrail?.hide();
  }
  return {
    hide() {
      unboundBlade?.draw(false, 0);
      hideTrail();
    },
    dispose() {
      for (const ribbon of ribbons) ribbon.dispose();
      spinTrail?.dispose();
      unboundBlade?.dispose();
    },
    draw(cue: WeaponSwing | undefined, now: number, origin: Vector3, empowered = false) {
      if (empowered && unboundWeapon)
        unboundBlade ??= createUnboundBlade(
          unboundWeapon.node,
          unboundWeapon.inner,
          unboundWeapon.tip,
        );
      // The empowered blade shows what the hero can do; only the trails can be turned off, and
      // what they replace stays off too.
      unboundBlade?.draw(empowered, now);
      if (!devicePreferences.get().weaponTrails) {
        spinTrail?.hide();
        hideTrail();
        return;
      }
      if (spinWeapon && cue && 'remaining' in cue && cue.skill === style.spinSkill) {
        for (const ribbon of ribbons) ribbon.hide();
        spinTrail ??= createHammerSpinTrail(body.getScene(), trailBrushRoughness(hero));
        if (Vector3.DistanceSquared(previousOrigin, origin) > 1) spinTrail.hide();
        previousOrigin.copyFrom(origin);
        Vector3.TransformCoordinatesToRef(
          spinWeapon.tip,
          spinWeapon.node.computeWorldMatrix(true),
          spinTip,
        );
        spinTrail.draw(cue, now, origin, spinTip);
        return;
      }
      spinTrail?.hide();
      if (
        cue &&
        ('remaining' in cue ||
          cue.skill === 'basic' ||
          style.skills?.includes(cue.skill) ||
          (cue.phase && style.phases?.includes(cue.phase)))
      ) {
        // A knockback or pull can instantly move the combatant between two samples.
        if (Vector3.DistanceSquared(previousOrigin, origin) > 1) hideTrail();
        previousOrigin.copyFrom(origin);
        for (const ribbon of ribbons) ribbon.draw(cue, now, origin, empowered);
      } else hideTrail();
    },
  };
}
