import { authoredCombatHz, authoredTicksAtRate } from '../session/tick-time.ts';
import { CombatEffectKind as Effect } from './effect-kind.ts';

export interface ActiveSlow {
  readonly percent: number;
  /** Each application keeps its own timer and their percentages add up. */
  readonly stacking?: true;
  ticks: number;
  delay: number;
}
export interface CrowdControlState {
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
interface TimedControl<Kind extends Effect> {
  readonly kind: Kind;
  readonly ticks: number;
}
export type CrowdControlEffect =
  | (TimedControl<typeof Effect.Slow> & {
      readonly percent: number;
      readonly delay: number;
      readonly stacking?: true;
    })
  | TimedControl<typeof Effect.Blind>
  | TimedControl<typeof Effect.Silence>
  | TimedControl<typeof Effect.Stagger>
  | TimedControl<typeof Effect.Stun>
  | TimedControl<typeof Effect.Taunt>;

export const slow = (ticks: number, percent = 45, delay = 0): CrowdControlEffect => ({
  kind: Effect.Slow,
  ticks,
  percent,
  delay,
});
/** A slow whose applications add up, each with its own timer. */
export const stackingSlow = ({
  ticks,
  percent,
}: {
  ticks: number;
  percent: number;
}): CrowdControlEffect => ({
  kind: Effect.Slow,
  ticks,
  percent,
  delay: 0,
  stacking: true,
});
export const silence = (ticks: number): CrowdControlEffect => ({
  kind: Effect.Silence,
  ticks,
});
export const stagger = (ticks: number): CrowdControlEffect => ({
  kind: Effect.Stagger,
  ticks,
});
export const stun = (ticks: number): CrowdControlEffect => ({ kind: Effect.Stun, ticks });
export const blind = (ticks: number): CrowdControlEffect => ({ kind: Effect.Blind, ticks });
export const taunt = (ticks: number): CrowdControlEffect => ({ kind: Effect.Taunt, ticks });

export function actionLocked(
  combatant: Pick<CrowdControlState, 'staggered' | 'stunned' | 'launchDuration'>,
) {
  return !!(combatant.staggered || combatant.stunned || combatant.launchDuration);
}
export function activeSlow(combatant: Pick<CrowdControlState, 'slows'>): ActiveSlow | undefined {
  let strongest: ActiveSlow | undefined;
  let stackedPercent = 0;
  let stackedTicks = 0;
  for (const effect of combatant.slows) {
    if (effect.delay) continue;
    if (!effect.stacking) strongest ??= effect;
    else {
      stackedPercent += effect.percent;
      stackedTicks = Math.max(stackedTicks, effect.ticks);
    }
  }
  return stackedPercent > (strongest?.percent ?? 0)
    ? { percent: Math.min(100, stackedPercent), ticks: stackedTicks, delay: 0 }
    : strongest;
}

export function advanceSilenceAndSlows(victim: Pick<CrowdControlState, 'silenced' | 'slows'>) {
  if (victim.silenced) victim.silenced--;
  for (let i = victim.slows.length - 1; i >= 0; i--) {
    const slow = victim.slows[i]!;
    if (slow.delay) slow.delay--;
    else if (--slow.ticks === 0) victim.slows.splice(i, 1);
  }
}
export function advanceStunAndStagger(victim: Pick<CrowdControlState, 'stunned' | 'staggered'>) {
  if (victim.stunned) victim.stunned--;
  if (victim.staggered) victim.staggered--;
}

export function clearCrowdControl(victim: CrowdControlState) {
  victim.silenced = 0;
  victim.slows.length = 0;
  victim.stunned = victim.launchDuration = 0;
  victim.staggered = victim.staggerGuard = 0;
  victim.blindUntil = 0;
  victim.taunt = null;
}

export function applyCrowdControl(
  victim: CrowdControlState,
  effects: readonly CrowdControlEffect[],
  tick: number,
  source: number | null,
  staggerProtectionTicks: number,
) {
  for (const effect of effects) {
    switch (effect.kind) {
      case Effect.Slow: {
        const { percent, delay, ticks, stacking } = effect;
        if (stacking) {
          victim.slows.push({ percent, delay, ticks, stacking });
          break;
        }
        const existing = victim.slows.find(
          (s) => !s.stacking && s.percent === percent && s.delay === delay,
        );
        if (existing) existing.ticks = Math.max(existing.ticks, effect.ticks);
        else {
          victim.slows.push({ percent: effect.percent, ticks: effect.ticks, delay: effect.delay });
          victim.slows.sort((a, b) => b.percent - a.percent);
        }
        break;
      }
      case Effect.Silence:
        victim.silenced = Math.max(victim.silenced, effect.ticks);
        break;
      case Effect.Blind:
        victim.blindUntil = Math.max(victim.blindUntil, tick + effect.ticks);
        break;
      case Effect.Taunt:
        if (source !== null) victim.taunt = { from: source, until: tick + effect.ticks };
        break;
      case Effect.Stun:
        victim.stunned = Math.max(victim.stunned, effect.ticks);
        if (effect.ticks > 0) victim.castInterruptions++;
        break;
      case Effect.Stagger:
        if (!victim.staggerGuard) {
          victim.staggered = effect.ticks;
          victim.staggerGuard = effect.ticks + staggerProtectionTicks;
        }
        break;
    }
  }
}

const staggerProtectionTicks = 24;

export function applyAuthoredCrowdControl(
  target: CrowdControlState,
  effects: readonly CrowdControlEffect[],
  tick: number,
  source: number | null,
  tickRate = authoredCombatHz,
) {
  const timed =
    tickRate === authoredCombatHz
      ? effects
      : effects.map((effect) => ({
          ...effect,
          ticks: authoredTicksAtRate(effect.ticks, tickRate),
          ...(effect.kind === Effect.Slow && {
            delay: authoredTicksAtRate(effect.delay, tickRate),
          }),
        }));
  applyCrowdControl(
    target,
    timed,
    tick,
    source,
    authoredTicksAtRate(staggerProtectionTicks, tickRate),
  );
}
