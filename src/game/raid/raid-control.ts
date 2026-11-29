import { RaidEffectKind } from './raid-effect-kind.ts';

export interface ActiveSlow {
  readonly percent: number;
  ticks: number;
  delay: number;
}
export interface RaidControl {
  // Strongest first. Weaker effects continue counting down while covered.
  slows: ActiveSlow[];
  silenced: number;
  stunned: number;
  /** A stun or knockout invalidates any aim that started before the hit. */
  castInterruptions: number;
  staggered: number;
  staggerGuard: number;
  blindUntil: number;
  taunt: { readonly from: number; readonly until: number } | null;
  launchDuration: number;
}
interface TimedControl<Kind extends RaidEffectKind> {
  readonly kind: Kind;
  readonly ticks: number;
}
export type CrowdControlEffect =
  | (TimedControl<typeof RaidEffectKind.Slow> & {
      readonly percent: number;
      readonly delay: number;
    })
  | TimedControl<typeof RaidEffectKind.Blind>
  | TimedControl<typeof RaidEffectKind.Silence>
  | TimedControl<typeof RaidEffectKind.Stagger>
  | TimedControl<typeof RaidEffectKind.Stun>
  | TimedControl<typeof RaidEffectKind.Taunt>;

export const slow = (ticks: number, percent = 45, delay = 0): CrowdControlEffect => ({
  kind: RaidEffectKind.Slow,
  ticks,
  percent,
  delay,
});
export const silence = (ticks: number): CrowdControlEffect => ({
  kind: RaidEffectKind.Silence,
  ticks,
});
export const stagger = (ticks: number): CrowdControlEffect => ({
  kind: RaidEffectKind.Stagger,
  ticks,
});
export const stun = (ticks: number): CrowdControlEffect => ({ kind: RaidEffectKind.Stun, ticks });
export const blind = (ticks: number): CrowdControlEffect => ({ kind: RaidEffectKind.Blind, ticks });
export const taunt = (ticks: number): CrowdControlEffect => ({ kind: RaidEffectKind.Taunt, ticks });

export function actionLocked(
  runner: Pick<RaidControl, 'staggered' | 'stunned' | 'launchDuration'>,
) {
  return !!(runner.staggered || runner.stunned || runner.launchDuration);
}
export const activeSlow = (runner: Pick<RaidControl, 'slows'>) =>
  runner.slows.find((s) => s.delay === 0);
export function advanceSlows(victim: RaidControl) {
  for (let i = victim.slows.length - 1; i >= 0; i--) {
    const slow = victim.slows[i]!;
    if (slow.delay) slow.delay--;
    else if (--slow.ticks === 0) victim.slows.splice(i, 1);
  }
}
export function applyCrowdControl(
  victim: RaidControl,
  effects: readonly CrowdControlEffect[],
  tick: number,
  source: number | null,
) {
  for (const effect of effects) {
    switch (effect.kind) {
      case RaidEffectKind.Slow: {
        const existing = victim.slows.find(
          (s) => s.percent === effect.percent && s.delay === effect.delay,
        );
        if (existing) existing.ticks = Math.max(existing.ticks, effect.ticks);
        else {
          victim.slows.push({ percent: effect.percent, ticks: effect.ticks, delay: effect.delay });
          victim.slows.sort((a, b) => b.percent - a.percent);
        }
        break;
      }
      case RaidEffectKind.Silence:
        victim.silenced = Math.max(victim.silenced, effect.ticks);
        break;
      case RaidEffectKind.Blind:
        victim.blindUntil = Math.max(victim.blindUntil, tick + effect.ticks);
        break;
      case RaidEffectKind.Taunt:
        if (source !== null) victim.taunt = { from: source, until: tick + effect.ticks };
        break;
      case RaidEffectKind.Stun:
        victim.stunned = Math.max(victim.stunned, effect.ticks);
        if (effect.ticks > 0) victim.castInterruptions++;
        break;
      case RaidEffectKind.Stagger:
        if (!victim.staggerGuard) {
          victim.staggered = effect.ticks;
          victim.staggerGuard = effect.ticks + 24;
        }
        break;
    }
  }
}
