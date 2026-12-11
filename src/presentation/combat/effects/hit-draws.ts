import type { Draw, ShapeDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { LightPattern } from '@run-and-raid/engine-core/fx.ts';
import { fadeOut, flashOut, heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatParticle } from '#content/combat/asset-paths.ts';
import type { CombatTarget } from '#game/combat/combat-state.ts';
import { impactOutcome } from '#game/combat/pawn-feedback.ts';
import { contactBurstLights, contactLight } from './burst-light.ts';
import type { CombatEffectScene } from './combat-effect-draws.ts';
import { cameraPlane, lightSprite } from './draw-kit.ts';
import { fixedGroundPoint } from './effect-space.ts';
import { flameSprites } from './flame-sprites.ts';
import {
  impactBurstDuration,
  impactColor,
  impactFragments,
  impactGlintStyle,
  impactShape,
  type ImpactShape,
} from './impact-shape.ts';

/** The painted particle a burst of light is drawn through, and the pattern without it. */
const burstImages = {
  magic: { texture: combatParticle('magic_01'), pattern: 'burst' },
  lightning: { texture: combatParticle('spark_05'), pattern: 'glint' },
} as const satisfies Partial<Record<ImpactShape, { texture: string; pattern: LightPattern }>>;
/** The images hits draw, for a stage to load before its match. */
export const hitTextures = Object.values(burstImages).map(({ texture }) => texture);

/** The heat shimmer, ice glint or electric afterglow that lingers by a burst. */
const contactLights = {
  fire: { color: '#ffad77', pattern: 'haze' },
  ice: { color: '#e6fcff', pattern: 'glint' },
  lightning: { color: '#8cafff', pattern: 'halo' },
} as const;

/** How long the edge of a chip is for each metre of its size: Babylon's octahedron of size 1. */
const chipSpan = 2 * Math.SQRT2;

/** The turn that points a shape's upright axis along a direction. */
function along({ x, y, z }: Vec3) {
  const length = Math.hypot(x, y, z);
  return length
    ? { yaw: Math.atan2(x, z), pitch: Math.acos(Math.max(-1, Math.min(1, y / length))) }
    : { yaw: 0, pitch: 0 };
}

/**
 * The bursts where hits land: shards, drops or chips of the hit's element or weapon opening in the
 * plane that faces the viewer, a tongue of fire or a flash of light; the sharp glint of the
 * strongest hit on each target; the light an element leaves by the burst; and the contact lights
 * of skills that have them, alone for a skill that shows nothing else.
 */
export function hitDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, reducedMotion } = scene;
  const draws: Draw[] = [];
  if (view.result) return draws;
  const now = view.tick + subtick;
  const groundTick = scene.groundTick ?? now;
  const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
  const { right, rise } = cameraPlane(scene.camera);
  /** A point `u` across and `v` up the plane that faces the viewer from `center`. */
  const inPlane = (center: Vec3, u: number, v: number): Vec3 => ({
    x: center.x + right.x * u + rise.x * v,
    y: center.y + right.y * u + rise.y * v,
    z: center.z + right.z * u + rise.z * v,
  });
  const glints = new Map<CombatTarget, { opacity: number; draw: Draw }>();
  for (const hit of view.healthChanges) {
    const outcome = impactOutcome(hit);
    // Boss discharges and positive health changes have their own contact effects.
    if (!outcome || hit.from === null) continue;
    const source = view.combatants[hit.from];
    const kind = impactShape(hit, source?.hero);
    if (!kind) continue;
    const age = now - hit.tick;
    if (age < 0) continue;
    const duration = impactBurstDuration(kind);
    const contact = contactLight(hit, source?.hero, age, reducedMotion);
    if (contact?.only ? !contact.light && !contact.afterglow : age >= duration) continue;
    const target = typeof hit.target === 'number' ? view.combatants[hit.target] : undefined;
    if (
      target &&
      scene.viewerTeam !== undefined &&
      target.team !== scene.viewerTeam &&
      (target.heroView.concealedUntil ?? 0) > view.tick
    )
      continue;
    const point = groundPointAfter(hit, Math.max(0, groundTick - hit.tick));
    const lights = (drift = 0) => {
      for (const sample of contactBurstLights(hit, point, source, !!target, contact!, drift))
        draws.push(
          ...lightSprite(
            { x: sample.x, y: sample.y, z: sample.z },
            sample.width,
            sample.opacity,
            sample,
            { rotation: sample.rotation ?? 0, texture: sample.texture },
          ),
        );
    };
    if (contact?.only) {
      lights();
      continue;
    }

    const t = age / duration;
    const scale = reducedMotion ? 0.95 : 0.55 + 1.05 * Math.sin((t * Math.PI) / 2);
    let [across, tall, turn, drift, opacity] = [scale, scale, 0, 0, heldFade(t, 1, 0.5)];
    if (kind === 'fire') tall *= 1.6;
    if (!reducedMotion)
      switch (kind) {
        case 'blunt':
          [across, tall, opacity] = [scale * 1.25, scale * 0.72, 1 - t * t];
          break;
        case 'slash':
          [across, tall, turn] = [scale * 1.18, scale * 0.65, -0.45 - t * 0.52];
          break;
        case 'arrow':
          [tall, opacity] = [scale * 0.58, 1 - t];
          break;
        case 'bullet':
          [across, tall, opacity] = [scale * 0.68, scale * 0.68, flashOut(t)];
          break;
        case 'fire':
          drift = 0.65 * t;
          turn = 0.1 * Math.sin(2 * Math.PI * t);
          break;
        case 'ice':
          drift = 0.3 * t - 0.6 * t * t;
          break;
        case 'lightning':
          [across, tall, opacity] = [0.65 + 0.65 * (1 - t), 0.7 + 0.8 * (1 - t), flashOut(t)];
          break;
        case 'poison':
          // Viscous drops fan out, hang for a moment and fall below the contact.
          drift = 1.45 * t - 1.85 * t * t;
          [across, tall] = [0.65 + t, 0.8 + 0.55 * t * t];
          break;
        case 'magic':
          turn = 0.85 * (1 - (1 - t) ** 2);
          break;
      }
    const body = {
      x: point.x,
      y: hit.elevation + (target ? 1.05 : 1.8) + drift,
      z: point.z - (target ? 0.55 : 0.15),
    };
    if (opacity > 0) {
      const color = impactColor(kind);
      if (kind === 'fire') {
        draws.push(...flameSprites(body, across, tall, opacity, turn));
      } else if (kind === 'magic' || kind === 'lightning') {
        const { texture, pattern } = burstImages[kind];
        draws.push(
          ...lightSprite(
            body,
            1.6 * across,
            opacity,
            { color, pattern },
            { height: 1.6 * tall, rotation: turn, texture, blend: 'normal' },
          ),
        );
      } else {
        // The pieces separate as the burst grows out of the contact, in the viewer's plane.
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        const spin = (u: number, v: number) => [u * c - v * s, u * s + v * c] as const;
        for (const [index, piece] of impactFragments(
          kind === 'poison' ? 'poison' : kind,
        ).entries()) {
          const [u, v] = spin(
            0.34 * Math.sin(piece.angle) * across,
            0.34 * Math.cos(piece.angle) * tall,
          );
          const center = inPlane(body, u, v);
          let shape: ShapeDraw;
          if (kind === 'poison') {
            const drop = 0.27 - 0.04 * index;
            shape = {
              kind: 'shape',
              shape: 'sphere',
              center,
              size: { x: drop * 0.88 * across, y: drop * 1.3 * tall, z: drop * 0.85 * across },
              ...along(inPlane({ x: 0, y: 0, z: 0 }, ...spin(0, 1))),
              surface: 'flat',
              ink: { color, opacity },
            };
          } else {
            // A chip points away from the contact, as long as its height and as thick as its width.
            const [du, dv] = spin(Math.sin(piece.angle) * across, Math.cos(piece.angle) * tall);
            shape = {
              kind: 'shape',
              shape: 'octahedron',
              center,
              size: {
                x: chipSpan * piece.width * across,
                y: chipSpan * piece.height * Math.hypot(du, dv),
                z: chipSpan * piece.width * across,
              },
              ...along(inPlane({ x: 0, y: 0, z: 0 }, du, dv)),
              surface: 'flat',
              ink: { color, opacity },
            };
          }
          draws.push(shape);
        }
      }
    }
    if (contact) lights(drift);
    if (reducedMotion) continue;

    // One sharp contact on each target: the strongest hit's.
    const style = impactGlintStyle(hit, age, outcome, kind);
    const glint = glints.get(hit.target);
    if (style && style.opacity > (glint?.opacity ?? 0)) {
      const [sprite] = lightSprite(
        { x: body.x, y: body.y, z: body.z - 0.08 },
        style.width,
        style.opacity,
        style,
        { height: style.width * 0.7, rotation: -0.38 },
      );
      if (sprite) glints.set(hit.target, { opacity: style.opacity, draw: sprite });
    }

    if (kind === 'fire' || kind === 'ice' || kind === 'lightning') {
      const look = contactLights[kind];
      const at = { x: body.x, y: body.y, z: body.z - 0.06 };
      if (kind === 'fire') {
        const curl = Math.sin(t * 2 * Math.PI);
        draws.push(
          ...lightSprite(
            { x: at.x + 0.15 * curl, y: at.y + 0.25 + t * 0.38, z: at.z },
            0.85 + 0.65 * t,
            0.55 * Math.sin(Math.PI * (0.15 + 0.85 * t)),
            look,
            { height: 1.1 + 0.5 * t, rotation: 0.22 * curl },
          ),
        );
      } else if (kind === 'ice') {
        // A single highlight sweeps diagonally across the separating ice facets.
        const shine = Math.sin(Math.PI * t);
        draws.push(
          ...lightSprite(
            { x: at.x + (t - 0.5) * 0.65, y: at.y + t * 0.27, z: at.z },
            0.65 + 0.75 * shine,
            shine,
            look,
            { height: 0.45 + 0.38 * shine, rotation: -0.23 },
          ),
        );
      } else {
        // The thin arc collapses first. Its diffuse blue halo lingers without another flash.
        draws.push(
          ...lightSprite(at, 0.55 + 0.85 * t, 0.8 * fadeOut(t), look, { height: 1.3 - 0.35 * t }),
        );
      }
    }
  }
  for (const { draw } of glints.values()) draws.push(draw);
  return draws;
}
