import type { Draw, LabelSpan } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatStatusIcon } from '#content/combat/asset-paths.ts';
import { CombatEffectKind } from '#game/combat/effect-kind.ts';
import { pawnConditions, type PawnConditions } from '#game/combat/pawn-feedback.ts';
import type { CombatantView, CombatPoint } from '#game/combat/combat-state.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { cameraPlane, fan, lightInk, lightSprite } from '../draw-kit.ts';
import { createRestMistSampler, phaseAura, restMistLook } from './status-aura.ts';

type Point = readonly [number, number, number];
/** The strokes of a glyph in its own plane: x to the right, y up, in metres. */
export type GlyphStroke = readonly (readonly [number, number])[];

/** The icon a silenced combatant shows over its head. */
export const silenceIcon = combatStatusIcon('silence');

export const statusGlyphs = {
  // A crossed speech bubble, a dizzy swirl, an anger mark, a closed eye and an ice crystal.
  [CombatEffectKind.Confuse]: [
    // The original marks confusion with a white swirl over the head.
    Array.from({ length: 27 }, (_, i) => {
      const angle = (i * Math.PI) / 6;
      const radius = 0.03 + 0.0075 * i;
      return [radius * Math.cos(angle), radius * Math.sin(angle)] as const;
    }),
  ],
  [CombatEffectKind.Silence]: [
    [
      [-0.2, 0.13],
      [0.2, 0.13],
      [0.2, -0.07],
      [-0.04, -0.07],
      [-0.14, -0.16],
      [-0.14, -0.07],
      [-0.2, -0.07],
      [-0.2, 0.13],
    ],
    [
      [-0.19, -0.18],
      [0.19, 0.2],
    ],
  ],
  [CombatEffectKind.Taunt]: [
    [
      [-0.18, 0.03],
      [-0.08, 0.07],
      [-0.03, 0.18],
    ],
    [
      [0.04, 0.16],
      [0.08, 0.08],
      [0.18, 0.04],
    ],
    [
      [0.17, -0.04],
      [0.08, -0.08],
      [0.04, -0.17],
    ],
    [
      [-0.04, -0.18],
      [-0.08, -0.08],
      [-0.18, -0.04],
    ],
  ],
  [CombatEffectKind.Blind]: [
    [
      [-0.23, 0.07],
      [-0.11, -0.025],
      [0, -0.05],
      [0.11, -0.025],
      [0.23, 0.07],
    ],
    [
      [-0.12, -0.02],
      [-0.18, -0.12],
    ],
    [
      [0, -0.04],
      [0, -0.15],
    ],
    [
      [0.12, -0.02],
      [0.18, -0.12],
    ],
  ],
  [CombatEffectKind.Frostbite]: [
    [
      [-0.17, -0.01],
      [0.02, 0.24],
      [0.17, 0.015],
      [-0.02, -0.22],
      [-0.17, -0.01],
    ],
    [
      [0.02, 0.24],
      [0.055, -0.025],
      [-0.02, -0.22],
    ],
    [
      [-0.17, -0.01],
      [0.055, -0.025],
      [0.17, 0.015],
    ],
  ],
} satisfies Partial<Record<CombatEffectKind, GlyphStroke[]>>;

/** The colour of each status's mark. */
export const statusMarkColors = {
  [CombatEffectKind.Stun]: '#ffffff',
  [CombatEffectKind.Slow]: '#7fdfff',
  [CombatEffectKind.Haste]: '#97ffac',
  [CombatEffectKind.Silence]: '#e3a5ff',
  [CombatEffectKind.Confuse]: '#fff4fb',
  [CombatEffectKind.Taunt]: '#ff8364',
  [CombatEffectKind.Blind]: '#cfbeff',
  [CombatEffectKind.Frostbite]: '#bcf4ff',
};
export type MarkedStatus = keyof typeof statusMarkColors;
export const markedStatuses = Object.keys(statusMarkColors) as MarkedStatus[];

/** The name of a status a stage writes over a combatant, as the combat text keys it. */
export type StatusName =
  | 'stun'
  | 'knockedUp'
  | 'stagger'
  | 'silence'
  | 'confused'
  | 'taunted'
  | 'blind'
  | 'frostbite'
  | 'poisoned'
  | 'burning'
  | 'slowed';

/** The harmful statuses that are named over a combatant and lit on the ground under it. */
export const statusStyles = [
  [CombatEffectKind.Stun, '#ffc457', 'stun'],
  [CombatEffectKind.KnockUp, '#ffe3a3', 'knockedUp'],
  [CombatEffectKind.Stagger, '#ff9b57', 'stagger'],
  [CombatEffectKind.Silence, '#d585ff', 'silence'],
  [CombatEffectKind.Confuse, '#ff9fcb', 'confused'],
  [CombatEffectKind.Taunt, '#ff775a', 'taunted'],
  [CombatEffectKind.Blind, '#ab9af5', 'blind'],
  [CombatEffectKind.Frostbite, '#94f4ff', 'frostbite'],
  [CombatEffectKind.Poison, '#aada55', 'poisoned'],
  [CombatEffectKind.Burn, '#ff955c', 'burning'],
  [CombatEffectKind.Slow, '#86baff', 'slowed'],
] as const satisfies readonly (readonly [keyof PawnConditions, string, StatusName])[];
export const hasStatusLabel = (effect: CombatEffectKind) =>
  statusStyles.some(([kind]) => kind === effect);

/** How high a status label's line is, its outline, and how many names stand on a line. */
const label = { size: 0.285, outline: '#211d26', perLine: 2 } as const;
/** The glow on the ground under a combatant with harmful statuses. */
const groundGlow = { lift: 0.024, diameter: 3.8, spreadTicks: 10, opacity: 0.62 } as const;
/** How wide a glyph's strokes are, in metres. */
const glyphStroke = 0.05;
const defaultBarHeight = 2.2;

const hex = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255)
    .toString(16)
    .padStart(2, '0');
const rgb = (r: number, g: number, b: number) => '#' + hex(r) + hex(g) + hex(b);

/**
 * The arcs that circle a combatant: three bands around the crown with a star at the head of each
 * for a stun, around the ankles with a drip under each for a slow, rising curls for haste. Points
 * are in the mark's own space, before it turns.
 */
function circlingBands(kind: MarkedStatus) {
  const stun = kind === CombatEffectKind.Stun;
  const bands: { points: Point[]; offsets: Point[]; color: string }[] = [];
  const drips: Point[][] = [];
  const stars: { center: Point; tips: Point[][] }[] = [];
  for (let sector = 0; sector < 3; sector++) {
    const start = (sector * Math.PI * 2) / 3;
    const edge = (t: number, top: boolean): Point => {
      const angle = start + t * 1.64;
      const radius = stun ? 0.55 + (top ? 0.075 * t : 0) : 0.46;
      const lift = stun ? 0.08 * t : kind === CombatEffectKind.Haste ? 0.24 * t : 0;
      const width = stun ? 0.085 * t : 0.08 * Math.sin(Math.PI * t);
      return [radius * Math.cos(angle), lift + (top ? width : 0), radius * Math.sin(angle)];
    };
    // A stun's amber wake widens and brightens toward its moving star, so it is laid in pieces.
    const pieces = stun ? 4 : 1;
    for (let piece = 0; piece < pieces; piece++) {
      const points: Point[] = [];
      const offsets: Point[] = [];
      for (let step = (piece * 8) / pieces; step <= ((piece + 1) * 8) / pieces; step++) {
        const [bottom, top] = [edge(step / 8, false), edge(step / 8, true)];
        points.push([(bottom[0] + top[0]) / 2, (bottom[1] + top[1]) / 2, (bottom[2] + top[2]) / 2]);
        offsets.push([
          (top[0] - bottom[0]) / 2,
          (top[1] - bottom[1]) / 2,
          (top[2] - bottom[2]) / 2,
        ]);
      }
      const t = (piece + 0.5) / pieces;
      bands.push({
        points,
        offsets,
        color: stun ? rgb(0.5 + 0.5 * t, 0.21 + 0.5 * t, 0.03) : statusMarkColors[kind],
      });
    }
    if (kind === CombatEffectKind.Slow) {
      const [x, y, z] = edge(0.5, false);
      drips.push([edge(0.35, false), edge(0.65, false), [x, y - 0.12, z]]);
    } else if (stun) {
      const [x, y, z] = edge(1, false);
      const size = 0.21 - sector * 0.03;
      // Two crossed star faces keep the fast-moving silhouette visible from either side.
      stars.push({
        center: [x, y, z],
        tips: [0, Math.PI / 2].map((plane) =>
          Array.from({ length: 10 }, (_, i): Point => {
            const angle = (i * Math.PI) / 5;
            const radius = size * (i % 2 ? 0.45 : 1);
            const side = radius * Math.sin(angle);
            return [
              x + side * Math.cos(plane),
              y + radius * Math.cos(angle),
              z + side * Math.sin(plane),
            ];
          }),
        ),
      });
    }
  }
  return { bands, drips, stars };
}
const bandsOf = new Map<MarkedStatus, ReturnType<typeof circlingBands>>();

/** When each combatant's ground glow began to spread, and for which statuses. */
const spreading = new WeakMap<CombatantView, { key: string; started: number }>();
/** The rest mist of each match, by its combatants, around where this frame draws them. */
const mists = new WeakMap<object, ReturnType<typeof createRestMistSampler>>();
let drawnAt: (r: CombatantView) => CombatPoint = (r) => r;

/**
 * The marks of a combatant's statuses: the healing mist of a hero at rest, the aura of a phased
 * one, a glow on the ground in the colours of its harmful statuses, stars circling a stunned
 * head, bands round the ankles of a slowed or hasted body, a glyph over the head for each of
 * silence, confusion, taunt, blindness and frostbite, and the names of its harmful statuses above
 * them all when the stage can write them (`CombatEffectScene.statusName`).
 */
export function statusMarkDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, positions, reducedMotion } = scene;
  const draws: Draw[] = [];
  const now = view.tick + subtick;
  const frame = reducedMotion ? 0 : now;
  const phase = frame * 0.085;
  const barHeight = (slot: number) => scene.barHeight?.(slot) ?? defaultBarHeight;
  const hidden = (r: CombatantView) =>
    !!r.respawn ||
    r.hp <= 0 ||
    !!view.result ||
    (scene.viewerTeam !== undefined &&
      r.team !== scene.viewerTeam &&
      (r.heroView.concealedUntil ?? 0) > view.tick);
  const at = (r: CombatantView): CombatPoint => positions[r.slot] ?? r;

  drawnAt = at;
  let mist = mists.get(view.combatants);
  if (!mist) mists.set(view.combatants, (mist = createRestMistSampler((r) => drawnAt(r))));
  for (const sprite of mist(view, subtick, scene.groundTick, reducedMotion, hidden)) {
    const { color, pattern } = restMistLook[sprite.kind];
    draws.push(
      ...lightSprite({ x: sprite.x, y: sprite.y, z: sprite.z }, sprite.diameter, sprite.opacity, {
        color,
        pattern,
      }),
    );
  }

  const { right, rise } = cameraPlane(scene.camera);
  /** A point of a glyph's plane, which faces the camera, `turn` radians about its middle. */
  const onGlyph = (middle: Vec3, [x, y]: readonly [number, number], turn = 0): Vec3 => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [u, v] = [x * c - y * s, x * s + y * c];
    return {
      x: middle.x + right.x * u + rise.x * v,
      y: middle.y + right.y * u + rise.y * v,
      z: middle.z + right.z * u + rise.z * v,
    };
  };

  for (const r of view.combatants) {
    if (hidden(r)) {
      spreading.delete(r);
      continue;
    }
    const active = pawnConditions(view, r);
    const point = at(r);
    const aura = phaseAura(r, now, reducedMotion);
    if (aura && aura.opacity > 0)
      draws.push({
        kind: 'disc',
        center: { x: point.x, y: r.floor + 0.045, z: point.z },
        radius: aura.diameter / 2,
        ink: lightInk(aura, aura.opacity),
        yaw: aura.rotation,
      });

    const harmful = statusStyles.filter(([kind]) => active[kind]);
    if (harmful.length) {
      // The glow spreads out from the feet each time the set of statuses changes.
      const key = harmful.map(([kind]) => kind).join();
      let spread = spreading.get(r);
      if (!spread || spread.key !== key || now < spread.started)
        spreading.set(r, (spread = { key, started: now }));
      const age = reducedMotion ? 1 : Math.min(1, (now - spread.started) / groundGlow.spreadTicks);
      const diameter = groundGlow.diameter * (1 - 0.56 * (1 - age) ** 2);
      // Each status lights the same spreading glow in its own colour.
      const share = harmful.length > 1 ? 0.72 / harmful.length : 1;
      for (const [, color] of harmful)
        draws.push({
          kind: 'disc',
          center: { x: point.x, y: r.floor + groundGlow.lift, z: point.z },
          radius: diameter / 2,
          ink: lightInk({ color, pattern: 'status-spread' }, groundGlow.opacity * share),
        });
    } else spreading.delete(r);

    const glyphCount =
      Number(!!active.silence) +
      Number(!!active.confuse) +
      Number(!!active.taunt) +
      Number(!!active.blind) +
      Number(!!active.frostbite);
    let glyphX = (1 - glyphCount) * 0.27;
    const height = scene.height(r.slot);
    const aboveBar = height + barHeight(r.slot);
    const around = scene.bodyScale?.(r.slot)?.around ?? 1;
    for (const kind of markedStatuses) {
      if (!active[kind]) continue;
      const color = statusMarkColors[kind];
      if (
        kind === CombatEffectKind.Stun ||
        kind === CombatEffectKind.Slow ||
        kind === CombatEffectKind.Haste
      ) {
        const stun = kind === CombatEffectKind.Stun;
        const middle = {
          x: point.x,
          y: stun ? aboveBar + 0.52 : height + (kind === CombatEffectKind.Slow ? 0.2 : 0.29),
          z: point.z,
        };
        // The stars circle a wide crown as far out as a hero's; even the 18-tick wagon stun shows
        // three quarters of a revolution. The ankle bands stand around a wide body.
        const yaw = stun
          ? (-frame * Math.PI) / 12
          : kind === CombatEffectKind.Slow
            ? -phase / 4
            : phase;
        const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
        const place = ([x, y, z]: Point): Vec3 => ({
          x: middle.x + around * (x * c + z * s),
          y: middle.y + (stun ? around : 1) * y,
          z: middle.z + around * (z * c - x * s),
        });
        const turn = ([x, y, z]: Point): Vec3 => ({
          x: around * (x * c + z * s),
          y: (stun ? around : 1) * y,
          z: around * (z * c - x * s),
        });
        let bands = bandsOf.get(kind);
        if (!bands) bandsOf.set(kind, (bands = circlingBands(kind)));
        for (const band of bands.bands)
          draws.push({
            kind: 'polyline',
            points: band.points.map(place),
            offsets: band.offsets.map(turn),
            closed: false,
            width: 0,
            ink: { color: band.color, opacity: 1 },
          });
        for (const drip of bands.drips) draws.push(...fan(drip.map(place), { color, opacity: 1 }));
        for (const star of bands.stars) {
          for (const tips of star.tips)
            draws.push(...fan(tips.map(place), { color: '#ffc23a', opacity: 1 }));
          // Each star burns white-hot at its heart.
          draws.push(
            ...lightSprite(place(star.center), 0.2 * around, 0.9, {
              color: '#ffffc7',
              pattern: 'glint',
            }),
          );
        }
        continue;
      }
      const middle = {
        x: point.x + glyphX,
        y: aboveBar + (active.stun ? 1.12 : 0.32),
        z: point.z,
      };
      glyphX += 0.54;
      if (kind === CombatEffectKind.Silence) {
        draws.push({
          kind: 'sprite',
          center: middle,
          width: 0.54,
          height: 0.54,
          rotation: 0,
          ink: { color: '#ffffff', opacity: 1, texture: silenceIcon },
        });
        continue;
      }
      // The swirl turns about once a second, so it reads as dizziness and not as a still icon.
      const spin = kind === CombatEffectKind.Confuse ? (-frame * Math.PI) / 15 : 0;
      for (const stroke of statusGlyphs[kind])
        draws.push(strokeRibbon(stroke, (p) => onGlyph(middle, p, spin), color));
    }

    if (harmful.length && scene.statusName) {
      const clearance = active.stun ? (glyphCount ? 1.42 : 0.88) : glyphCount ? 0.62 : 0.17;
      const names: LabelSpan[] = harmful.map(([, color, name]) => ({
        text: scene.statusName!(name),
        color,
      }));
      const lines: LabelSpan[][] = [];
      for (let i = 0; i < names.length; i += label.perLine)
        lines.push(names.slice(i, i + label.perLine));
      draws.push({
        kind: 'label',
        anchor: { x: point.x, y: aboveBar + clearance, z: point.z },
        size: label.size,
        lines,
        outline: label.outline,
      });
    }
  }
  return draws;
}

/**
 * A stroke of a glyph as a flat ribbon in the glyph's plane, mitred at its corners. `width` is in
 * the glyph's own units, before `place` scales them.
 */
export function strokeRibbon(
  stroke: GlyphStroke,
  place: (point: readonly [number, number]) => Vec3,
  color: string,
  width: number = glyphStroke,
  opacity = 1,
): Draw {
  const half = width / 2;
  const normal = (from: readonly [number, number], to: readonly [number, number]) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [(to[1] - from[1]) / length, (from[0] - to[0]) / length] as const;
  };
  const points: Vec3[] = [];
  const offsets: Vec3[] = [];
  for (const [index, at] of stroke.entries()) {
    const before = normal(stroke[Math.max(0, index - 1)]!, stroke[Math.max(1, index)]!);
    const after = normal(
      stroke[Math.min(stroke.length - 2, index)]!,
      stroke[Math.min(stroke.length - 1, index + 1)]!,
    );
    const [nx, ny] = [before[0] + after[0], before[1] + after[1]];
    const length = Math.hypot(nx, ny) || 1;
    // A corner widens so the stroke keeps its width along both arms, up to twice as much.
    const mitre = Math.min(2, 1 / Math.max(0.5, (nx * before[0] + ny * before[1]) / length));
    const reach = (half * mitre) / length;
    const centre = place(at);
    const edge = place([at[0] + nx * reach, at[1] + ny * reach]);
    points.push(centre);
    offsets.push({ x: edge.x - centre.x, y: edge.y - centre.y, z: edge.z - centre.z });
  }
  return { kind: 'polyline', points, offsets, closed: false, width: 0, ink: { color, opacity } };
}
