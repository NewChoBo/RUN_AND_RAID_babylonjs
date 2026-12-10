/** Stable IDs for combat effects used by skill rules, pawn feedback and the FX gallery. */
export const CombatEffectKind = {
  Stun: 'stun',
  Stagger: 'stagger',
  Silence: 'silence',
  Confuse: 'confuse',
  Slow: 'slow',
  Taunt: 'taunt',
  Blind: 'blind',
  KnockUp: 'knockUp',
  Push: 'push',
  Pull: 'pull',
  Haste: 'haste',
  Frostbite: 'frostbite',
  Burn: 'burn',
  Poison: 'poison',
  Barrier: 'barrier',
  Counter: 'counter',
  Lifesteal: 'lifesteal',
} as const;

export type CombatEffectKind = (typeof CombatEffectKind)[keyof typeof CombatEffectKind];
