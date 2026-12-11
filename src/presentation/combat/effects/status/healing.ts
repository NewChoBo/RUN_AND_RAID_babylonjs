import type { Draw, Ink } from '@run-and-raid/engine-core/contract/frame.ts';
import { fadeOut, heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { combatParticle } from '#content/combat/asset-paths.ts';
import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { sampleAlliedHealPulse } from '../action-effects.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { cameraPlane, lightInk, lightSprite } from '../draw-kit.ts';
import { fixedGroundPoint, flatFxGround } from '../effect-space.ts';

/** The spark that heads a flight of healing and glows where a heal lands. */
export const healingSpark = combatParticle('spark_05');

const segments = 10;
const pulseTicks = 16;
const defaultBarHeight = 2.2;
// Three crosses around the torso stay legible against both the road and the character's outfit.
const crosses = [
  [-0.52, 0.02, 0.19],
  [0.5, 0.25, 0.15],
  [0.23, -0.26, 0.1],
] as const;

const spark = (color: string): Ink => ({
  color,
  opacity: 1,
  pattern: 'glint',
  texture: healingSpark,
  blend: 'normal',
});
const hex = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255)
    .toString(16)
    .padStart(2, '0');

/**
 * Healing: the green energy that flies from a fallen rival to whoever finished it, the seal of
 * an allied heal under its recipient, and the crosses and glow of any other heal as it lands.
 */
export function healingDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, positions, reducedMotion } = scene;
  const draws: Draw[] = [];
  if (view.result) return draws;
  const now = view.tick + subtick;
  const groundTick = scene.groundTick ?? now;
  const groundPointAfter = scene.groundPointAfter ?? fixedGroundPoint;
  const groundAt = scene.groundAt === flatFxGround ? undefined : scene.groundAt;
  const barHeight = (slot: number) => scene.barHeight?.(slot) ?? defaultBarHeight;
  const visible = (slot: number) => {
    const combatant = view.combatants[slot];
    return (
      !!combatant &&
      !combatant.respawn &&
      (scene.viewerTeam === undefined ||
        combatant.team === scene.viewerTeam ||
        (combatant.heroView.concealedUntil ?? 0) <= view.tick)
    );
  };

  if (!reducedMotion)
    for (const flight of view.healingFlights) {
      if (!visible(flight.target)) continue;
      const age = now - flight.started;
      const t = Math.min(1, Math.max(0, age / (flight.arrives - flight.started)));
      const end = positions[flight.target]!;
      const startY = flight.elevation + 0.5 * barHeight(flight.victim);
      const origin = groundPointAfter(flight, Math.max(0, groundTick - flight.started));
      const endY = scene.height(flight.target) + 0.5 * barHeight(flight.target);
      const side = flight.target % 2 ? 1 : -1;
      const along = (u: number): Vec3 => {
        const at = Math.max(0, t - 0.24 * (1 - u));
        const bend = Math.sin(Math.PI * at);
        return flightPoint(origin, end, startY, endY, at, side * 1.15 * bend, 1.4 * bend);
      };
      // The ribbon brightens from a faint tail to its head, a run of upright strips.
      for (let piece = 0; piece < segments / 2; piece++) {
        const points: Vec3[] = [];
        const offsets: Vec3[] = [];
        for (let i = 2 * piece; i <= 2 * piece + 2; i++) {
          const u = i / segments;
          points.push(along(u));
          offsets.push({ x: 0, y: 0.07 * Math.sin(Math.PI * u), z: 0 });
        }
        const u = (2 * piece + 1) / segments;
        draws.push({
          kind: 'polyline',
          points,
          offsets,
          closed: false,
          width: 0,
          ink: {
            color: `#${hex(0.18 + u * 0.5)}ff${hex(0.16 + u * 0.35)}`,
            opacity: 0.1 + u * 0.85,
          },
        });
      }
      draws.push({
        kind: 'sprite',
        center: along(1),
        width: 0.68,
        height: 0.68,
        rotation: 0,
        ink: spark('#abff74'),
      });
    }

  // An allied heal lays a seal of light under its recipient.
  for (const cue of view.actions) {
    const pulse = sampleAlliedHealPulse(view, cue, now, reducedMotion);
    if (!pulse || !visible(pulse.target.slot)) continue;
    const { x, z } = positions[pulse.target.slot]!;
    const y = scene.height(pulse.target.slot);
    const floor = groundAt?.(x, z) ?? y;
    draws.push(
      {
        kind: 'disc',
        center: { x, y: floor + 0.045, z },
        radius: pulse.diameter / 2,
        ink: lightInk(pulse, 0.5 * pulse.opacity),
      },
      ...[1, 0.71].map((scale, index) => ({
        kind: 'ring' as const,
        center: { x, y: floor + 0.07, z },
        radius: pulse.diameter * scale * 0.509,
        thickness: pulse.diameter * scale * 0.018,
        ink: { color: pulse.color, opacity: pulse.opacity * (index ? 0.65 : 1) },
      })),
    );
    for (const star of pulse.particles)
      draws.push(
        ...lightSprite({ x: x + star.x, y: y + star.y, z: z + star.z }, star.width, star.opacity, {
          color: pulse.particleColor,
          pattern: pulse.particlePattern,
        }),
      );
  }

  // Any other heal shows crosses that rise off the torso of whoever it lands on.
  const lastHeal: number[] = [];
  for (const change of view.healthChanges) {
    const displayTick = change.displayTick ?? change.tick;
    if (change.amount <= 0 || typeof change.target !== 'number' || displayTick > now) continue;
    const source = change.from === null ? undefined : view.combatants[change.from];
    const customCast =
      source && typeof change.skill === 'number'
        ? skillFx(`${source.hero}:${skillKeys[change.skill]}`)?.alliedHealPulse
        : undefined;
    if (!customCast)
      lastHeal[change.target] = Math.max(lastHeal[change.target] ?? -Infinity, displayTick);
  }
  const { right, rise } = cameraPlane(scene.camera);
  const across = (center: Vec3, sideways: number, up: number): Vec3 => ({
    x: center.x + right.x * sideways + rise.x * up,
    y: center.y + right.y * sideways + rise.y * up,
    z: center.z + right.z * sideways + rise.z * up,
  });
  for (const combatant of view.combatants) {
    const age = now - (lastHeal[combatant.slot] ?? -Infinity);
    if (age < 0 || age >= pulseTicks || !visible(combatant.slot)) continue;
    const { x, z } = positions[combatant.slot]!;
    const t = age / pulseTicks;
    const y = scene.height(combatant.slot) + 0.5 * barHeight(combatant.slot);
    const center = { x, y: y + (reducedMotion ? 0 : 0.6 * t), z };
    const ink = { color: '#fff6bf', opacity: heldFade(t, 1, 2 / 3) };
    for (const [sideways, up, size] of crosses) {
      const middle = across(center, sideways, up);
      const bar = (long: Vec3, short: Vec3) =>
        draws.push({
          kind: 'polyline',
          points: [
            across(middle, -size * long.x, -size * long.y),
            across(middle, size * long.x, size * long.y),
          ],
          offsets: Array(2).fill(scale(short, 0.32 * size)),
          closed: false,
          width: 0,
          ink,
        });
      bar({ x: 1, y: 0, z: 0 }, rise);
      bar({ x: 0, y: 1, z: 0 }, right);
    }
    if (!reducedMotion) {
      const width = 1.6 * (1.1 + 0.5 * t);
      const opacity = 0.85 * fadeOut(t);
      if (opacity > 0)
        draws.push({
          kind: 'sprite',
          center: { x, y, z },
          width,
          height: width,
          rotation: 0,
          ink: { ...spark('#ffda72'), opacity },
        });
    }
  }
  return draws;
}

const scale = (vector: Vec3, by: number): Vec3 => ({
  x: vector.x * by,
  y: vector.y * by,
  z: vector.z * by,
});

/** A point on the arc a flight of healing takes from `origin` to `end`, `t` of the way. */
function flightPoint(
  origin: CombatPoint,
  end: CombatPoint,
  startY: number,
  endY: number,
  t: number,
  side: number,
  lift: number,
): Vec3 {
  return {
    x: origin.x + (end.x - origin.x) * t + side,
    y: startY + (endY - startY) * t + lift,
    z: origin.z + (end.z - origin.z) * t,
  };
}
