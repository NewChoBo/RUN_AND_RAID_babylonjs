import type { CombatView } from '#game/combat/combat-match.ts';
import type { ProjectileTrace } from '#game/combat/projectiles.ts';
import type { OrbFlightStyle } from '#content/combat/hero-fx/types.ts';

export function projectileAdvance(shot: CombatView['projectiles'][number], subtick: number) {
  return Math.min(shot.remaining, shot.metersPerTick * subtick);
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
  if (!style.wake || reducedMotion || shot.remaining <= 0) return { halo };
  const trail = Math.min(style.wake.length, shot.attack.flight.reach - shot.remaining + advance);
  const bend = style.wake.bend * ripple * trail;
  const fadeIn = style.wake.fadeInDistance > 0 ? Math.min(1, trail / style.wake.fadeInDistance) : 1;
  const wake = {
    color: style.wake.color,
    pattern: style.wake.pattern,
    roughness: style.wake.roughness,
    x: x - shot.dx * trail + shot.dz * bend,
    y: style.height + style.wake.rise * trail,
    z: z - shot.dz * trail - shot.dx * bend,
    width: style.wake.width + style.wake.widthRipple * ripple,
    opacity: style.wake.opacity * fadeIn,
  };
  return { halo, wake };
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
