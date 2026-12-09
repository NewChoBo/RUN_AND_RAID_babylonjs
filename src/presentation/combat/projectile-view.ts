import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { screenTurn } from './effects/grain.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { ProjectileTrace } from '#game/combat/projectiles/projectiles.ts';
import type { FlightWakeStyle, OrbFlightStyle } from '#content/combat/hero-fx/types.ts';
import type { FlightPoint } from '#game/combat/projectiles/homing-shots.ts';
import { infusionFor, type CombatElement } from '#game/combat/element.ts';
import { attackInfusions } from '#game/heroes/infusion.ts';

/**
 * The element laid over a shot by its shooter's infusions, read from the shooter as it is now.
 * Undefined for a plain shot.
 */
export function shotElement(
  combatants: CombatView['combatants'],
  shot: { readonly caster: number; readonly skill: number | 'basic' },
): CombatElement | undefined {
  const caster = combatants[shot.caster];
  return caster && infusionFor(attackInfusions(caster), shot.skill)?.element;
}

export function projectileAdvance(shot: CombatView['projectiles'][number], subtick: number) {
  return Math.min(shot.remaining, shot.metersPerTick * subtick);
}

/** Horizontal distance already flown, including this part of the current tick. */
export function projectileTravel(shot: CombatView['projectiles'][number], advance: number) {
  return shot.attack.flight.reach / Math.hypot(1, shot.slope ?? 0) - shot.remaining + advance;
}

export function homingWakeLights(
  style: FlightWakeStyle,
  previous: Readonly<FlightPoint>,
  tip: Readonly<FlightPoint>,
) {
  const x = previous.x - tip.x;
  const y = previous.height - tip.height;
  const z = previous.z - tip.z;
  const distance = Math.hypot(x, y, z);
  if (distance === 0) return [];
  const fraction = Math.min(1, style.length / distance);
  return Array.from({ length: style.segments }, (_, index) => {
    const progress = (index + 1) / style.segments;
    const step = progress * fraction;
    return {
      x: tip.x + x * step,
      y: tip.height + y * step,
      z: tip.z + z * step,
      width: style.width * (1 - 0.48 * progress),
      opacity: style.opacity * (1 - 0.82 * progress),
    };
  });
}

export function orbFlightLights(
  style: OrbFlightStyle,
  shot: CombatView['projectiles'][number],
  position: { x: number; z: number },
  advance: number,
  tick: number,
  reducedMotion: boolean,
  /** Where the picture is seen from. With it, the wake's grain lies along the flight. */
  viewer?: { readonly eye: Vec3; readonly look: Vec3 },
) {
  // The wake is streaked along the flight, climbing as it falls behind.
  const rotation =
    viewer && style.wake
      ? screenTurn(viewer.eye, viewer.look, { x: -shot.dx, y: style.wake.rise, z: -shot.dz })
      : 0;
  const ripple = reducedMotion ? 0 : Math.sin(tick * style.ripplePerTick + shot.caster);
  const { x, z } = position;
  const height = (shot.height ?? style.height) + (shot.slope ?? 0) * advance;
  const halo = {
    ...style.halo,
    x,
    y: height,
    z,
    width: style.halo.width + style.halo.widthRipple * ripple,
  };
  const wake = style.wake;
  if (!wake || reducedMotion || shot.remaining <= 0) return [halo];
  const length = Math.min(wake.length, projectileTravel(shot, advance));
  if (length <= 0) return [halo];
  const fadeIn = wake.fadeInDistance > 0 ? Math.min(1, length / wake.fadeInDistance) : 1;
  return [
    halo,
    ...Array.from({ length: wake.segments }, (_, index) => {
      const progress = (index + 1) / wake.segments;
      const trail = length * progress;
      const bend = wake.bend * ripple * trail;
      return {
        color: wake.color,
        pattern: wake.pattern,
        roughness: wake.roughness,
        x: x - shot.dx * trail + shot.dz * bend,
        y: height + (wake.rise - (shot.slope ?? 0)) * trail,
        z: z - shot.dz * trail - shot.dx * bend,
        width: (wake.width + wake.widthRipple * ripple) * (1 - progress * 0.35),
        opacity: wake.opacity * fadeIn * (1 - progress * 0.6),
        rotation,
      };
    }),
  ];
}

export function visibleProjectileTrace(trace: Readonly<ProjectileTrace>, now: number) {
  const length = Math.min(
    trace.stop?.distance ?? trace.range,
    (now - trace.tick) * trace.metresPerTick,
  );
  const end = trace.stop?.tick ?? trace.tick + Math.ceil(trace.range / trace.metresPerTick);
  const opacity = 1 - Math.max(0, now - end) / Math.max(1, trace.fadeTicks);
  if (length > 0 && opacity > 0) return { length, opacity };
}
