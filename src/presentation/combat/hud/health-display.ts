import type { BarLook } from '@run-and-raid/engine-core/runtime/bar-painter.ts';
import {
  respawnProtected,
  type CombatantView,
  type CombatTarget,
  type HealthChange,
} from '#game/combat/combat-state.ts';

// The video measurements put one health bar division at about 200 HP.
const HP_PER_SEGMENT = 200;
export function healthMeter(combatant: CombatantView, tick: number) {
  const alive = !combatant.respawn && combatant.hp > 0;
  const shield =
    alive && combatant.barrier && combatant.barrier.until > tick && combatant.barrier.amount > 0
      ? combatant.barrier
      : null;
  const hp = alive ? combatant.hp : 0;
  const barrier = shield?.amount ?? 0;
  return {
    hp,
    barrier,
    ...(shield?.source && { barrierSource: shield.source }),
    total: hp + barrier,
    max: combatant.stats.hp + (shield?.capacity ?? barrier),
    invulnerable: alive && respawnProtected(combatant, tick),
    reducedDamage: alive && combatant.shield > 0,
    guarding: alive && (combatant.heroView.guardUntil ?? 0) > tick,
  };
}
export type CombatVitals = ReturnType<typeof healthMeter>;

const accentColors = { invulnerable: '#fff1b9', reducedDamage: '#f9cb73', guarding: '#d3aeff' };

/** Health just lost stays on the bar this long, then drains away over `drainSeconds`. */
export const damageTrailTiming = { holdSeconds: 0.25, drainSeconds: 0.45 } as const;

/**
 * The health a bar still shows white above `hp`, `now` ticks into the match (with the part of a
 * tick drawn), from the recent health changes of `target`. Undefined when nothing is draining.
 * The changes are kept a second, longer than a trail lasts.
 */
export function damageTrail(
  changes: readonly HealthChange[],
  target: CombatTarget,
  hp: number,
  max: number,
  now: number,
  tickRate: number,
): number | undefined {
  const { holdSeconds, drainSeconds } = damageTrailTiming;
  let lost = 0;
  for (const change of changes) {
    if (change.target !== target || change.amount >= 0) continue;
    const age = (now - change.tick) / tickRate;
    if (age < 0 || age >= holdSeconds + drainSeconds) continue;
    const left = age <= holdSeconds ? 1 : 1 - (age - holdSeconds) / drainSeconds;
    // Quick at first, then settling onto the health, as a drained bar does.
    lost += -change.amount * left * left;
  }
  // Whole points: the bar is repainted only when what it shows changes.
  const trail = Math.min(max, Math.round(hp + lost));
  return trail > hp ? trail : undefined;
}

/** How a health bar shows these vitals: fill, the health just lost, division marks and edges. */
export function healthBarLook(vitals: CombatVitals, ally: boolean, trail?: number): BarLook {
  const bottom = [
    ...(vitals.reducedDamage ? [accentColors.reducedDamage] : []),
    ...(vitals.guarding ? [accentColors.guarding] : []),
  ];
  return {
    hp: vitals.hp,
    barrier: vitals.barrier,
    max: vitals.max,
    ally,
    segment: HP_PER_SEGMENT,
    ...(trail !== undefined && trail > vitals.hp && { trail }),
    ...((vitals.invulnerable || bottom.length > 0) && {
      accents: {
        ...(vitals.invulnerable && { top: accentColors.invulnerable }),
        ...(bottom.length > 0 && { bottom }),
      },
    }),
  };
}

/** The health bar of a decoy: only health, with no barrier or guard of its own. */
export const decoyBarLook = (decoy: { hp: number; maxHp: number; ally: boolean }) =>
  healthBarLook(
    {
      hp: decoy.hp,
      barrier: 0,
      total: decoy.hp,
      max: decoy.maxHp,
      invulnerable: false,
      reducedDamage: false,
      guarding: false,
    },
    decoy.ally,
  );

/** What the shared combat numbers ask about each change. */
export const combatNumberRules = { age: combatNumberAge, look: combatNumberStyle };

function combatNumberAge(change: HealthChange, tick: number, tickRate: number) {
  return (tick - (change.displayTick ?? change.tick)) / tickRate;
}

export function combatNumberStyle(
  { amount, target, visual, damageType, critical }: HealthChange,
  viewer: number,
) {
  if (amount > 0) return { kind: 'heal' } as const;
  const kind = target === viewer ? 'taken' : 'dealt';
  const damage =
    visual === 'fire' || visual === 'ice' || visual === 'poison' || visual === 'lightning'
      ? visual
      : (damageType ?? (visual === 'magic' ? 'magic' : 'physical'));
  return { kind, damage, ...(critical && { critical }) } as const;
}
