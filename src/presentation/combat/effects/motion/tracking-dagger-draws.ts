import type { ShapeDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { TrackingDagger } from '#game/heroes/swift/swift.ts';
import { daggerSpeed } from '#game/heroes/swift/tuning.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { flatFxGround, fxFlightFloor } from '../effect-space.ts';

/** The steel of a thrown dagger, and its grip and guard. */
const steel = '#eedbff';
const hilt = '#9a5788';
/**
 * A dagger's parts along its length from its point's base, in metres: a flat four-sided blade,
 * then the guard and the grip behind it.
 */
const parts = [
  { shape: 'cone', along: 0, size: { x: 0.16, y: 0.56, z: 0.064 }, color: steel },
  { shape: 'box', along: -0.27, size: { x: 0.24, y: 0.045, z: 0.07 }, color: hilt },
  { shape: 'cylinder', along: -0.36, size: { x: 0.08, y: 0.17, z: 0.08 }, color: hilt },
] as const;

/** Where each dagger left from: the ground under its release, which its flight floor starts on. */
const origins = new WeakMap<TrackingDagger, { x: number; z: number; floor: number }>();

/**
 * Thrown daggers that follow their targets, as draws every driver shows the same. Each flies
 * point first along its recorded path and closes on its target within the tick.
 */
export function trackingDaggerDraws(scene: CombatEffectScene): ShapeDraw[] {
  const { view, subtick, positions } = scene;
  const groundAt = scene.groundAt ?? flatFxGround;
  const groundTick = scene.groundTick ?? view.tick + subtick;
  const draws: ShapeDraw[] = [];
  for (const combatant of view.combatants) {
    const shot = combatant.heroView.trackingDagger;
    if (!shot || view.tick < shot.releaseTick || combatant.respawn) continue;
    const target = typeof shot.target === 'number' ? view.combatants[shot.target] : undefined;
    if (target?.respawn) continue;
    const end = target
      ? (positions[target.slot] ?? target)
      : scene.objectiveContact?.(shot.target, shot, groundTick);
    if (!end) continue;
    const to: Vec3 = { x: end.x, y: target ? scene.height(target.slot) + 1 : 1.8, z: end.z };
    let origin = origins.get(shot);
    if (!origin) {
      const cast = view.actions
        .slice()
        .reverse()
        .find((cue) => cue.slot === combatant.slot && cue.fx === 'trackingDagger');
      const point = view.tick === shot.releaseTick ? shot : (cast?.from ?? combatant);
      origin = {
        x: point.x,
        z: point.z,
        floor: view.tick === shot.releaseTick ? combatant.floor : groundAt(point.x, point.z),
      };
      origins.set(shot, origin);
    }
    const height = shot.height + fxFlightFloor(shot, origin, origin.floor, end, target?.floor ?? 0);
    const gap = Math.hypot(to.x - shot.x, to.y - height, to.z - shot.z);
    const fraction = gap ? Math.min(1, (subtick * daggerSpeed) / (combatant.tickRate * gap)) : 1;
    const at: Vec3 = {
      x: shot.x + (to.x - shot.x) * fraction,
      y: height + (to.y - height) * fraction,
      z: shot.z + (to.z - shot.z) * fraction,
    };
    const dx = to.x - at.x,
      dy = to.y - at.y,
      dz = to.z - at.z;
    const length = Math.hypot(dx, dy, dz);
    // The point leads: the dagger's length turns onto its heading.
    const [x, y, z] = length > 1e-4 ? [dx / length, dy / length, dz / length] : [0, 1, 0];
    const turn = { yaw: Math.atan2(x, z), pitch: Math.acos(Math.max(-1, Math.min(1, y))) };
    for (const part of parts)
      draws.push({
        kind: 'shape',
        shape: part.shape,
        center: { x: at.x + x * part.along, y: at.y + y * part.along, z: at.z + z * part.along },
        size: part.size,
        ...turn,
        surface: part.color === steel ? 'flat' : 'lit',
        ink: { color: part.color, opacity: 1 },
      });
  }
  return draws;
}
