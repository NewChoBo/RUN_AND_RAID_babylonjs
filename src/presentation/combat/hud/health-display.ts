import type { BarLook } from '@run-and-raid/engine-core/runtime/bar-painter.ts';
import {
  respawnProtected,
  type CombatantView,
  type HealthChange,
} from '#game/combat/combat-state.ts';

// The video measurements put one health bar division at about 200 HP.
export const HP_PER_SEGMENT = 200;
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

/** How a health bar shows these vitals: fill, division marks and coloured edges. */
export function healthBarLook(vitals: CombatVitals, ally: boolean): BarLook {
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
    ...((vitals.invulnerable || bottom.length > 0) && {
      accents: {
        ...(vitals.invulnerable && { top: accentColors.invulnerable }),
        ...(bottom.length > 0 && { bottom }),
      },
    }),
  };
}

/** What the shared combat numbers ask about each change. */
export const combatNumberRules = { age: combatNumberAge, look: combatNumberStyle };

export function combatNumberAge(change: HealthChange, tick: number, tickRate: number) {
  return (tick - (change.displayTick ?? change.tick)) / tickRate;
}

export function combatNumberStyle(
  { amount, target, visual, damageType }: HealthChange,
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
      return { kind, damage: damageType ?? (visual === 'magic' ? 'magic' : 'physical') } as const;
  }
}
