import { authoredTicksAtRate } from '../session/tick-time.ts';

/**
 * Numbers a buff, a debuff or a passive can raise or lower. Defense and penetration feed the
 * mitigation step of a hit; the two percentages scale the hit before and after it
 * (docs/architecture/COMBAT.md#피해-계산).
 */
export interface CombatStatChanges {
  /** Physical defense points. Negative values break armor. */
  readonly armor?: number;
  /** Magic defense points. Negative values break resistance. */
  readonly magicResistance?: number;
  /**
   * Armor raised by a share of itself, in percent: +5 makes the grade and every point added to it
   * count 1.05 times. It does not deepen a broken armor.
   */
  readonly armorPercent?: number;
  /** Magic resistance raised by a share of itself, in percent. */
  readonly magicResistancePercent?: number;
  /** Share of the target's positive armor ignored, in percent. */
  readonly armorPenetrationPercent?: number;
  /** Share of the target's positive resistance ignored, in percent. */
  readonly magicPenetrationPercent?: number;
  /** Armor ignored after the percentage, in points. It never takes armor below zero. */
  readonly armorPenetration?: number;
  /** Resistance ignored after the percentage, in points. */
  readonly magicPenetration?: number;
  /** Damage this combatant deals, in percent: +30 deals 1.3 times. */
  readonly damageDealtPercent?: number;
  /** Damage this combatant takes after defense, in percent: +20 is vulnerable, −20 guarded. */
  readonly damageTakenPercent?: number;
  /** Basic attacks come this much faster, in percent: +25 shortens the interval by a fifth. */
  readonly attackSpeedPercent?: number;
  /**
   * Chance in percent that a basic attack, or a skill that lands as one, is a critical hit and
   * deals double (docs/architecture/COMBAT.md#치명타).
   */
  readonly criticalChancePercent?: number;
}
export type CombatStatKey = keyof CombatStatChanges;
const combatStatKeys = [
  'armor',
  'magicResistance',
  'armorPercent',
  'magicResistancePercent',
  'armorPenetrationPercent',
  'magicPenetrationPercent',
  'armorPenetration',
  'magicPenetration',
  'damageDealtPercent',
  'damageTakenPercent',
  'attackSpeedPercent',
  'criticalChancePercent',
] as const satisfies readonly CombatStatKey[];

/**
 * More or less damage against some targets, by the attacker's own rules: Drizz hits what is in
 * the air harder, Hof's skills hit the wagon softer. Read in the damage-dealt step.
 */
export interface TargetDamageBonus {
  readonly percent: number;
  /** Which of the attacker's hits it changes. Every hit when absent. */
  readonly hits?: 'basic' | 'skills';
  readonly target: 'airborne' | 'objective';
}

/** A timed change to a combatant's numbers, as a hit or a skill gives it. */
export interface StatEffect {
  /** Instances with the same key stack with each other and count against `maxStacks`. */
  readonly key: string;
  readonly stats: CombatStatChanges;
  /** Life in ticks at 30 Hz. */
  readonly ticks: number;
  /** Most instances of the key alive together; the oldest goes first. Unlimited when absent. */
  readonly maxStacks?: number;
  /**
   * `stack`: each application keeps its own timer. `refresh`: applying again restarts the timer
   * of every instance of the key.
   */
  readonly timing?: 'stack' | 'refresh';
}

export interface ActiveStatEffect {
  readonly key: string;
  readonly stats: CombatStatChanges;
  /** The slot that applied it, or null for the arena. */
  readonly source: number | null;
  /** The first tick it no longer counts. */
  until: number;
}

export interface StatEffectState {
  statEffects: ActiveStatEffect[];
}

/** Defense points taken off the target for a while: an armor break, a resistance break or both. */
export const defenseBreak = ({
  key,
  ticks,
  armor = 0,
  magicResistance = 0,
  maxStacks,
  timing = 'stack',
}: {
  key: string;
  ticks: number;
  armor?: number;
  magicResistance?: number;
  maxStacks?: number;
  timing?: StatEffect['timing'];
}): StatEffect => ({
  key,
  ticks,
  stats: {
    ...(armor && { armor: -armor }),
    ...(magicResistance && { magicResistance: -magicResistance }),
  },
  ...(maxStacks !== undefined && { maxStacks }),
  timing,
});

/** The target takes `percent` more damage for a while. Applying it again restarts it. */
export const vulnerability = ({
  key = 'vulnerable',
  ticks,
  percent,
}: {
  key?: string;
  ticks: number;
  percent: number;
}): StatEffect => ({
  key,
  ticks,
  stats: { damageTakenPercent: percent },
  maxStacks: 1,
  timing: 'refresh',
});

/** Give `effects` to `target` on `tick`. Ticks are authored at 30 Hz and converted here. */
export function applyStatEffects(
  target: StatEffectState,
  effects: readonly StatEffect[],
  tick: number,
  source: number | null,
  tickRate: number,
) {
  for (const effect of effects) {
    const until = tick + authoredTicksAtRate(effect.ticks, tickRate);
    if (effect.timing === 'refresh')
      for (const active of target.statEffects) if (active.key === effect.key) active.until = until;
    target.statEffects.push({ key: effect.key, stats: effect.stats, source, until });
    const limit = effect.maxStacks;
    if (limit === undefined) continue;
    let count = 0;
    for (const active of target.statEffects) if (active.key === effect.key) count++;
    for (let i = 0; count > limit && i < target.statEffects.length;) {
      if (target.statEffects[i]!.key === effect.key) {
        target.statEffects.splice(i, 1);
        count--;
      } else i++;
    }
  }
}

/** Drop what has run out by `tick`. */
export function pruneStatEffects(target: StatEffectState, tick: number) {
  let kept = 0;
  for (const effect of target.statEffects)
    if (effect.until > tick) target.statEffects[kept++] = effect;
  target.statEffects.length = kept;
}

/** Every stat summed over the effects alive on `tick`. Zero where nothing changes it. */
export function statEffectTotals(
  target: StatEffectState,
  tick: number,
): Required<CombatStatChanges> {
  const totals = Object.fromEntries(combatStatKeys.map((key) => [key, 0])) as Record<
    CombatStatKey,
    number
  >;
  for (const effect of target.statEffects) {
    if (effect.until <= tick) continue;
    for (const key of combatStatKeys) totals[key] += effect.stats[key] ?? 0;
  }
  return totals;
}

/** Add stat changes together. Missing values count as zero. */
export function sumStatChanges(...changes: (CombatStatChanges | undefined)[]) {
  const totals = Object.fromEntries(combatStatKeys.map((key) => [key, 0])) as Record<
    CombatStatKey,
    number
  >;
  for (const change of changes)
    if (change) for (const key of combatStatKeys) totals[key] += change[key] ?? 0;
  return totals as Required<CombatStatChanges>;
}
