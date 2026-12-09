import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { sampleShockwave } from './shockwave.ts';

/**
 * Rings that run out to a field's hit radius on each damage pulse.
 * Pulse k lands `k * fieldPulse` ticks after the field starts, the same clock the field's damage
 * uses, and no ring starts after the cue was cancelled. Radii are relative to the field centre.
 */
export function sampleFieldPulseWaves(
  cue: CombatAction,
  now: number,
  tickRate: number,
  reducedMotion: boolean,
) {
  const style = skillFx(cue.skillId)?.pulseWave;
  const interval = cue.fieldPulse;
  const radius = cue.fieldHitRadius ?? cue.footprint?.radius;
  if (!style || !interval || !radius || !cue.fieldTicks) return [];
  const start = cue.fieldImpactTick ?? cue.tick;
  const waves = [];
  const first = cue.fieldFirstPulse ?? interval;
  for (let pulse = start + first; pulse <= start + cue.fieldTicks; pulse += interval) {
    if (pulse >= (cue.cancelledAt ?? Infinity)) break;
    const age = ((now - pulse) * authoredCombatHz) / tickRate;
    if (age < 0 || age >= style.lifeTicks) continue;
    for (const ring of sampleShockwave(style, radius, age, reducedMotion))
      waves.push({
        pulseTick: pulse,
        radius: ring.radius,
        thickness: ring.thickness ?? 0.04,
        color: ring.color ?? style.color,
        opacity: ring.opacity,
      });
  }
  return waves;
}
