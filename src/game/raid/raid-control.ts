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
interface TimedControl<Kind extends string> {
  readonly kind: Kind;
  readonly ticks: number;
}
export type CrowdControlEffect =
  | (TimedControl<'slow'> & { readonly percent: number; readonly delay: number })
  | TimedControl<'blind'>
  | TimedControl<'silence'>
  | TimedControl<'stagger'>
  | TimedControl<'stun'>
  | TimedControl<'taunt'>;

export const slow = (ticks: number, percent = 45, delay = 0): CrowdControlEffect => ({
  kind: 'slow',
  ticks,
  percent,
  delay,
});
export const silence = (ticks: number): CrowdControlEffect => ({ kind: 'silence', ticks });
export const stagger = (ticks: number): CrowdControlEffect => ({ kind: 'stagger', ticks });
export const stun = (ticks: number): CrowdControlEffect => ({ kind: 'stun', ticks });
export const blind = (ticks: number): CrowdControlEffect => ({ kind: 'blind', ticks });
export const taunt = (ticks: number): CrowdControlEffect => ({ kind: 'taunt', ticks });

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
      case 'slow': {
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
      case 'silence':
        victim.silenced = Math.max(victim.silenced, effect.ticks);
        break;
      case 'blind':
        victim.blindUntil = Math.max(victim.blindUntil, tick + effect.ticks);
        break;
      case 'taunt':
        if (source !== null) victim.taunt = { from: source, until: tick + effect.ticks };
        break;
      case 'stun':
        victim.stunned = Math.max(victim.stunned, effect.ticks);
        if (effect.ticks > 0) victim.castInterruptions++;
        break;
      case 'stagger':
        if (!victim.staggerGuard) {
          victim.staggered = effect.ticks;
          victim.staggerGuard = effect.ticks + 24;
        }
        break;
    }
  }
}
