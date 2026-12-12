import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { heroFx, skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { HitBurstStyle } from '#content/combat/hero-fx/types.ts';
import { hitBursts, hitBurstWeights } from '#content/combat/hit-burst.ts';
import type { CombatPoint, CombatTarget } from '#game/combat/combat-state.ts';
import { impactOutcome } from '#game/combat/pawn-feedback.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { contactBurstLights, contactLight } from './burst-light.ts';
import type { CombatEffectScene } from './combat-effect-draws.ts';
import { cameraPlane, lightSprite } from './draw-kit.ts';
import { fixedGroundPoint } from './effect-space.ts';
import { flameSprites } from './flame-sprites.ts';
import {
  hitBurstTicks,
  sampleHitBurst,
  type HitBurstInstance,
  type HitBurstSample,
  type HitPiece,
  type HitPoint,
} from './hit-burst.ts';
import { hitKind } from './hit-kind.ts';

/**
 * Where a burst is drawn: the contact, the way the hit went and the way across it (unit lengths,
 * both in the plane the burst opens in), and the angle of the way the hit went on screen, from
 * the right toward the top.
 */
interface HitFrame {
  readonly contact: Vec3;
  readonly ahead: Vec3;
  readonly side: Vec3;
  readonly turn: number;
}

/** What a shield that soaks a hit up shows in place of its burst. */
const absorbedCore = { color: '#74cef5', pattern: 'halo' } as const;
/** How far a spray bends up off the line of the hit, so that it never reads as falling away. */
const upward = 0.2;
/** A hit on the ground throws its pieces up as well as on. */
const groundLift = 0.6;
/**
 * The faintest and thinnest line or piece of a burst that is drawn: an added light fainter than
 * this is lost on the lit ground, and is not worth a draw.
 */
const faintest = 0.15;
const thinnest = 0.008;
/** How bright a solid piece's wake is against the piece. */
const wake = 0.35;
/**
 * The pieces every burst of a frame throws between them. A single hit never comes near it; when
 * many land at once the smallest go, so the frame stays light (`crowdedPieces`).
 */
const crowdPieces = 18;

/** The turn that points a shape's upright axis along a direction. */
function along({ x, y, z }: Vec3) {
  const length = Math.hypot(x, y, z);
  return length
    ? { yaw: Math.atan2(x, z), pitch: Math.acos(Math.max(-1, Math.min(1, y / length))) }
    : { yaw: 0, pitch: 0 };
}

const place = (
  { contact, ahead, side }: HitFrame,
  { ahead: a, side: s, lift }: HitPoint,
): Vec3 => ({
  x: contact.x + ahead.x * a + side.x * s,
  y: contact.y + ahead.y * a + side.y * s + lift,
  z: contact.z + ahead.z * a + side.z * s,
});

/**
 * The way a hit from `from` to `to` went, as a burst takes it. On a body the burst opens in the
 * plane that faces the viewer, so the way is the hit's as the viewer sees it, bent a little up; on
 * the ground it rises as well as goes on. Without a way, it goes to the right of the picture.
 */
export function hitWay(
  from: CombatPoint | undefined,
  to: CombatPoint,
  onBody: boolean,
  camera: CombatEffectScene['camera'],
) {
  const { right, rise } = cameraPlane(camera);
  const dx = from ? to.x - from.x : 0;
  const dz = from ? to.z - from.z : 0;
  const distance = Math.hypot(dx, dz);
  const [wx, wz] = distance > 0.05 ? [dx / distance, dz / distance] : [right.x, right.z];
  let way: Vec3 = { x: wx, y: groundLift, z: wz };
  if (onBody) {
    let across = wx * right.x + wz * right.z;
    let up = wx * rise.x + wz * rise.z + upward;
    const length = Math.hypot(across, up);
    [across, up] = length > 0.05 ? [across / length, up / length] : [0, 1];
    way = {
      x: right.x * across + rise.x * up,
      y: right.y * across + rise.y * up,
      z: right.z * across + rise.z * up,
    };
  }
  return {
    yaw: Math.atan2(way.x, way.z),
    pitch: Math.atan2(way.y, Math.hypot(way.x, way.z)),
  };
}

/**
 * The frame a burst is drawn in: it opens in the plane through the way the hit went that faces
 * the viewer as squarely as it can.
 */
export function hitFrame(
  { position, yaw, pitch }: Pick<HitBurstInstance, 'position' | 'yaw' | 'pitch'>,
  camera: CombatEffectScene['camera'],
): HitFrame {
  const { right, rise } = cameraPlane(camera);
  const ahead = {
    x: Math.cos(pitch) * Math.sin(yaw),
    y: Math.sin(pitch),
    z: Math.cos(pitch) * Math.cos(yaw),
  };
  const { eye, look } = camera;
  const view = { x: look.x - eye.x, y: look.y - eye.y, z: look.z - eye.z };
  let side = {
    x: view.y * ahead.z - view.z * ahead.y,
    y: view.z * ahead.x - view.x * ahead.z,
    z: view.x * ahead.y - view.y * ahead.x,
  };
  const length = Math.hypot(side.x, side.y, side.z);
  side =
    length > 1e-6 ? { x: side.x / length, y: side.y / length, z: side.z / length } : { ...rise };
  return {
    contact: position,
    ahead,
    side,
    turn: Math.atan2(
      ahead.x * rise.x + ahead.y * rise.y + ahead.z * rise.z,
      ahead.x * right.x + ahead.z * right.z,
    ),
  };
}

/** Draws the core of a burst: the flash at its contact, drawn out along the hit. */
function coreDraws(
  draws: Draw[],
  core: NonNullable<HitBurstSample['core']>,
  frame: HitFrame,
  style: HitBurstStyle['core'],
  look: { readonly color: string; readonly pattern: HitBurstStyle['core']['pattern'] } = style,
) {
  draws.push(
    ...lightSprite(
      frame.contact,
      core.width,
      core.opacity,
      { ...look, roughness: style.roughness },
      { height: core.height, rotation: frame.turn },
    ),
  );
}

/**
 * Draws a burst in `color`: its core unless `withCore` is false, its mark and its pieces. A
 * streak, an ember's tail and a cut are brightest and widest at their heads; a shard, a chunk or a
 * drop is a solid at the head of its wake.
 */
export function hitBurstDraws(
  draws: Draw[],
  sample: HitBurstSample,
  frame: HitFrame,
  style: HitBurstStyle,
  color: string,
  withCore = true,
) {
  if (sample.core && withCore) coreDraws(draws, sample.core, frame, style.core);
  const mark = sample.mark;
  if (mark?.kind === 'cut') {
    for (let index = 1; index < mark.points.length; index++) {
      const from = mark.points[index - 1]!;
      const to = mark.points[index]!;
      // Thin at both ends; the end it is drawn toward is the brightest.
      const taper = Math.sin(Math.PI * ((from.along + to.along) / 2)) ** 0.6;
      const glow = 0.35 + 0.65 * to.along;
      const ends = { from: place(frame, from), to: place(frame, to) };
      draws.push(
        {
          kind: 'beam',
          ...ends,
          width: mark.width * taper,
          ink: { color, opacity: mark.opacity * glow, blend: 'add' },
        },
        {
          kind: 'beam',
          ...ends,
          width: 0.35 * mark.width * taper,
          ink: { color: '#ffffff', opacity: mark.opacity * glow, blend: 'add' },
        },
      );
    }
  } else if (mark?.kind === 'puff' && style.mark?.kind === 'puff') {
    // Dust lies level, whichever way the blow went.
    draws.push(
      ...lightSprite(place(frame, mark.at), mark.width, mark.opacity, style.mark, {
        height: mark.height,
      }),
    );
  } else if (mark?.kind === 'tongue' && style.mark?.kind === 'tongue') {
    // A flame stands upright; it leans part of the way toward where the hit went.
    let toward = frame.turn - Math.PI / 2;
    toward -= 2 * Math.PI * Math.round(toward / (2 * Math.PI));
    const lean = Math.max(-0.7, Math.min(0.7, style.mark.lean * toward));
    const base = place(frame, mark.at);
    draws.push(
      ...flameSprites(
        { x: base.x, y: base.y + 0.4 * mark.height, z: base.z },
        mark.width,
        mark.height,
        mark.opacity,
        lean,
      ),
    );
  }

  const { form } = style.spray;
  for (const piece of sample.pieces) {
    const { points } = piece;
    const head = place(frame, points[points.length - 1]!);
    if (form === 'shard' || form === 'chunk' || form === 'drop') {
      // A piece too faint to see is not sent at all.
      if (piece.opacity < faintest) continue;
      const tail = place(frame, points[0]!);
      const way = { x: head.x - tail.x, y: head.y - tail.y, z: head.z - tail.z };
      // A faint wake behind it while it can be seen, then the piece itself.
      if (wake * piece.opacity >= faintest)
        draws.push({
          kind: 'beam',
          from: tail,
          to: head,
          width: 0.25 * piece.width,
          ink: { color, opacity: wake * piece.opacity, blend: 'add' },
        });
      if (form === 'chunk')
        draws.push({
          kind: 'shape',
          shape: 'octahedron',
          center: head,
          size: { x: piece.length, y: 0.85 * piece.length, z: 0.7 * piece.length },
          yaw: piece.spin,
          pitch: 0.6 * piece.spin,
          roll: 0.3 * piece.spin,
          ink: { color, opacity: piece.opacity },
        });
      else
        draws.push({
          kind: 'shape',
          shape: form === 'shard' ? 'octahedron' : 'sphere',
          center: head,
          size:
            form === 'shard'
              ? { x: piece.width, y: piece.length, z: 0.6 * piece.width }
              : { x: piece.width, y: Math.max(piece.width, piece.length), z: piece.width },
          ...along(way),
          surface: 'flat',
          ink: { color, opacity: piece.opacity },
        });
      continue;
    }
    const arc = form === 'arc';
    const line = form === 'ember' ? 0.35 * piece.width : piece.width;
    for (let index = 1; index < points.length; index++) {
      const to = points[index]!;
      const glow = arc ? 1 : 0.35 + 0.65 * to.along;
      // A line too faint or too thin to see is not sent at all.
      if (piece.opacity * glow < faintest || line < thinnest) continue;
      const ends = { from: place(frame, points[index - 1]!), to: place(frame, to) };
      draws.push({
        kind: 'beam',
        ...ends,
        width: line * (arc ? 1 : 0.4 + 0.6 * to.along),
        ink: { color, opacity: piece.opacity * glow, blend: 'add' },
      });
      // An arc is white hot down its middle.
      if (arc)
        draws.push({
          kind: 'beam',
          ...ends,
          width: 0.35 * line,
          ink: { color: '#ffffff', opacity: piece.opacity, blend: 'add' },
        });
    }
    if (form === 'ember')
      draws.push(...lightSprite(head, 4 * piece.width, piece.opacity, { color, pattern: 'halo' }));
  }
}

/**
 * The bursts where hits land, for every renderer alike: each hit bursts in the shape of its kind,
 * the weapon that struck or the element it carries, thrown away from whoever struck; a basic
 * attack's lightest, an ultimate's heaviest. One core shows on each body, the strongest hit's. A
 * shield that soaks a hit up shows a pale flash instead. Skills with contact lights of their own
 * add them, alone for a skill that shows nothing else.
 */
export function hitDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, reducedMotion } = scene;
  const draws: Draw[] = [];
  if (view.result) return draws;
  const now = view.tick + subtick;
  const groundTick = scene.groundTick ?? now;
  const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
  const cores = new Map<CombatTarget, { strength: number; draws: Draw[] }>();
  const thrown: ThrownBurst[] = [];
  for (const hit of view.healthChanges) {
    const outcome = impactOutcome(hit);
    // Boss discharges and positive health changes have their own contact effects.
    if (!outcome || hit.from === null) continue;
    const source = view.combatants[hit.from];
    const kind = hitKind(hit, source?.hero);
    if (!kind) continue;
    const ticks = now - hit.tick;
    if (ticks < 0) continue;
    const target = typeof hit.target === 'number' ? view.combatants[hit.target] : undefined;
    if (
      target &&
      scene.viewerTeam !== undefined &&
      target.team !== scene.viewerTeam &&
      (target.heroView.concealedUntil ?? 0) > view.tick
    )
      continue;
    const contact = contactLight(hit, source?.hero, ticks, reducedMotion);
    const point = groundPointAfter(hit, Math.max(0, groundTick - hit.tick));
    if (contact) {
      for (const sample of contactBurstLights(hit, point, source, !!target, contact))
        draws.push(
          ...lightSprite(
            { x: sample.x, y: sample.y, z: sample.z },
            sample.width,
            sample.opacity,
            sample,
            { rotation: sample.rotation ?? 0, texture: sample.texture },
          ),
        );
      if (contact.only) continue;
    }
    const pick =
      typeof hit.skill === 'number' && source
        ? skillFx(`${source.hero}:${skillKeys[hit.skill]}`)?.hitBurst
        : undefined;
    if (pick === false) continue;

    const style = hitBursts[kind];
    const weight =
      hitBurstWeights.attack[
        hit.skill === 3
          ? 'ultimate'
          : hit.skill === undefined || hit.skill === 'basic'
            ? 'basic'
            : 'skill'
      ] * hitBurstWeights.impact[hit.impact ?? 'light'];
    const position = {
      x: point.x,
      y: hit.elevation + (target ? 1.05 : 1.8),
      z: point.z - (target ? 0.55 : 0.15),
    };
    const burst: HitBurstInstance = {
      kind,
      position,
      ...hitWay(scene.positions[hit.from] ?? source, hit, !!target, scene.camera),
      scale: weight,
      // A hero's own colour for its element; a weapon looks the same in any hand.
      tint: {
        color:
          pick?.tint ??
          (kind === hit.visual && source
            ? heroFx(heroKit(source.hero)).castColors?.[hit.visual]
            : undefined) ??
          style.color,
        opacity: 1,
      },
      seed: hit.tick * 17 + (typeof hit.target === 'number' ? hit.target : 9) * 5 + hit.from * 3,
      ageTicks: (ticks * authoredCombatHz) / (source?.tickRate ?? authoredCombatHz),
      coreOnly: reducedMotion || outcome !== 'damage',
    };
    const sample = sampleHitBurst(style, burst);
    const rate = (source?.tickRate ?? authoredCombatHz) / authoredCombatHz;
    const frame = hitFrame(burst, scene.camera);
    // One core on each body: the strongest hit's.
    if (sample.core) {
      const strength = sample.core.width * sample.core.opacity;
      const shown = cores.get(hit.target);
      if (strength > (shown?.strength ?? 0)) {
        const core: Draw[] = [];
        coreDraws(
          core,
          sample.core,
          frame,
          style.core,
          outcome === 'damage' ? style.core : absorbedCore,
        );
        cores.set(hit.target, { strength, draws: core });
      }
    }
    thrown.push({
      sample,
      frame,
      style,
      color: burst.tint.color,
      land: hit.tick,
      end: hit.tick + hitBurstTicks(style, weight) * rate,
    });
  }
  const kept = crowdedPieces(thrown);
  for (const { sample, frame, style, color } of thrown) {
    const shown = kept
      ? { ...sample, pieces: sample.pieces.filter((piece) => kept.has(piece)) }
      : sample;
    hitBurstDraws(draws, shown, frame, style, color, false);
  }
  for (const { draws: core } of cores.values()) draws.push(...core);
  return draws;
}

/** A burst of a frame: what it shows now, and the ticks it lands and is over on. */
interface ThrownBurst {
  readonly sample: HitBurstSample;
  readonly frame: HitFrame;
  readonly style: HitBurstStyle;
  readonly color: string;
  readonly land: number;
  readonly end: number;
}

/** A stray or one of the smallest pieces: what a burst in a crowd does without. */
const minor = ({ stray, size }: HitPiece) => stray || size < 0.5;

/**
 * The pieces a frame keeps when hits crowd it, or nothing when it keeps them all. A burst that
 * lands while another is still flying throws only its main pieces, no strays and none of the
 * smallest: one hit alone keeps every piece, and nothing a burst has thrown goes out before its
 * time when the next one lands. Past `crowdPieces` the smallest go, the oldest bursts' first.
 */
function crowdedPieces(thrown: readonly ThrownBurst[]) {
  let kept: Set<HitPiece> | undefined;
  const ranked: { piece: HitPiece; land: number }[] = [];
  thrown.forEach(({ sample, land }, index) => {
    const crowded = thrown.some(
      (other, at) =>
        at !== index &&
        (other.land < land || (other.land === land && at < index)) &&
        other.end > land,
    );
    for (const piece of sample.pieces)
      if (!crowded || !minor(piece)) ranked.push({ piece, land });
      else kept ??= new Set();
  });
  if (ranked.length > crowdPieces) {
    ranked.sort((a, b) => b.piece.size - a.piece.size || b.land - a.land);
    ranked.length = crowdPieces;
    kept = new Set();
  }
  if (kept) for (const { piece } of ranked) kept.add(piece);
  return kept;
}
