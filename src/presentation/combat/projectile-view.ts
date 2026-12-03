import type { CombatView } from '#game/combat/combat-match.ts';
import type { ProjectileTrace } from '#game/combat/projectiles.ts';
import { orbFlightStyles, type OrbFlightForm } from '#content/combat/fx-palette.ts';

export function projectileAdvance(shot: CombatView['projectiles'][number], subtick: number) {
  return Math.min(shot.remaining, shot.metersPerTick * subtick);
}

export function orbFlightLights(
  form: OrbFlightForm,
  shot: CombatView['projectiles'][number],
  position: { x: number; z: number },
  advance: number,
  tick: number,
  reducedMotion: boolean,
) {
  const style = orbFlightStyles[form];
  const ripple = reducedMotion ? 0 : Math.sin(tick * 0.28 + shot.caster);
  const { x, z } = position;
  const halo = {
    ...style.halo,
    x,
    y: 1,
    z,
    width: style.halo.width + 0.09 * ripple,
  };
  if (!style.wake || reducedMotion || shot.remaining <= 0) return { halo };
  const trail = Math.min(style.wake.length, shot.attack.flight.reach - shot.remaining + advance);
  const bend = 0.07 * ripple * trail;
  const wake = {
    color: style.wake.color,
    pattern: style.wake.pattern,
    roughness: style.wake.roughness,
    x: x - shot.dx * trail + shot.dz * bend,
    y: 1 + 0.16 * trail,
    z: z - shot.dz * trail - shot.dx * bend,
    width: style.wake.width + 0.1 * ripple,
    opacity: style.wake.opacity * Math.min(1, trail / 0.45),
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
