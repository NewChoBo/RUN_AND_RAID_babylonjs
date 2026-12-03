import type { CombatView } from '#game/combat/combat-match.ts';
import type { ProjectileTrace } from '#game/combat/projectiles.ts';

export function projectileAdvance(shot: CombatView['projectiles'][number], subtick: number) {
  return Math.min(shot.remaining, shot.metersPerTick * subtick);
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
