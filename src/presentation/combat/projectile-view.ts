import type { CombatView } from '#game/combat/combat-match.ts';
import type { ProjectileTrace } from '#game/combat/projectiles.ts';
import type { FlightWakeStyle, OrbFlightStyle } from '#content/combat/hero-fx/types.ts';
import type { FlightPoint } from '#game/combat/homing-shots.ts';

export function projectileAdvance(shot: CombatView['projectiles'][number], subtick: number) {
  return Math.min(shot.remaining, shot.metersPerTick * subtick);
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
) {
  const ripple = reducedMotion ? 0 : Math.sin(tick * style.ripplePerTick + shot.caster);
  const { x, z } = position;
  const halo = {
    ...style.halo,
    x,
    y: style.height,
    z,
    width: style.halo.width + style.halo.widthRipple * ripple,
  };
  const wake = style.wake;
  if (!wake || reducedMotion || shot.remaining <= 0) return [halo];
  const length = Math.min(wake.length, shot.attack.flight.reach - shot.remaining + advance);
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
        y: style.height + wake.rise * trail,
        z: z - shot.dz * trail - shot.dx * bend,
        width: (wake.width + wake.widthRipple * ripple) * (1 - progress * 0.35),
        opacity: wake.opacity * fadeIn * (1 - progress * 0.6),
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
