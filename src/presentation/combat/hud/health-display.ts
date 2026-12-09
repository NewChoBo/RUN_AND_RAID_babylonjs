import type { BarLook } from '@run-and-raid/engine-core/runtime/bar-painter.ts';
import {
  respawnProtected,
  type CombatantView,
  type HealthChange,
} from '#game/combat/combat-state.ts';

// Original footage shows divisions. The unit here uses restoration HP.
export const HP_PER_SEGMENT = 25;
export function healthMeter(runner: CombatantView, tick: number) {
  const alive = !runner.respawn && runner.hp > 0;
  const shield =
    alive && runner.barrier && runner.barrier.until > tick && runner.barrier.amount > 0
      ? runner.barrier
      : null;
  const hp = alive ? runner.hp : 0;
  const barrier = shield?.amount ?? 0;
  return {
    hp,
    barrier,
    ...(shield?.source && { barrierSource: shield.source }),
    total: hp + barrier,
    max: runner.stats.hp + (shield?.capacity ?? barrier),
    invulnerable: alive && respawnProtected(runner, tick),
    reducedDamage: alive && runner.shield > 0,
    guarding: alive && (runner.heroView.guardUntil ?? 0) > tick,
    /** Regenerating five times faster after going a while without damage. */
    resting: alive && !!runner.resting,
  };
}
export type CombatVitals = ReturnType<typeof healthMeter>;

const accentColors = {
  invulnerable: '#fff1b9',
  reducedDamage: '#f9cb73',
  guarding: '#d3aeff',
  resting: '#7fe39a',
};

/** How a health bar shows these vitals: fill, division marks and coloured edges. */
export function healthBarLook(vitals: CombatVitals, ally: boolean): BarLook {
  const bottom = [
    ...(vitals.reducedDamage ? [accentColors.reducedDamage] : []),
    ...(vitals.guarding ? [accentColors.guarding] : []),
    ...(vitals.resting ? [accentColors.resting] : []),
  ];
  return {
    hp: vitals.hp,
    barrier: vitals.barrier,
    max: vitals.max,
    ally,
    segment: HP_PER_SEGMENT,
    ...((vitals.invulnerable || bottom.length > 0) && {
      accents: {
        ...(vitals.invulnerable && { top: accentColors.invulnerable }),
        ...(bottom.length > 0 && { bottom }),
      },
    }),
  };
}

export function combatNumberAge(change: HealthChange, tick: number, tickRate: number) {
  return (tick - (change.displayTick ?? change.tick)) / tickRate;
}

export function combatNumberStyle(
  { amount, target, visual, school }: HealthChange,
  viewer: number,
) {
  if (amount > 0) return { kind: 'heal' } as const;
  const kind = target === viewer ? 'taken' : 'dealt';
  switch (visual) {
    case 'fire':
    case 'ice':
    case 'poison':
    case 'lightning':
      return { kind, damage: visual } as const;
    default:
      return { kind, damage: school ?? (visual === 'magic' ? 'magic' : 'physical') } as const;
  }
}
