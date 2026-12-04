import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';
import { fadeOut, spreadFrom } from '@run-and-raid/engine-core/runtime/envelope.ts';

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
  for (let pulse = start + interval; pulse <= start + cue.fieldTicks; pulse += interval) {
    if (pulse >= (cue.cancelledAt ?? Infinity)) break;
    const seconds = (now - pulse) / tickRate;
    if (seconds < 0 || seconds >= style.seconds) continue;
    const t = seconds / style.seconds;
    const grow = reducedMotion ? 1 : spreadFrom(style.startScale, t);
    waves.push({
      pulseTick: pulse,
      radius: radius * grow,
      thickness: style.thickness,
      color: style.color,
      opacity: style.opacity * fadeOut(t),
    });
  }
  return waves;
}
