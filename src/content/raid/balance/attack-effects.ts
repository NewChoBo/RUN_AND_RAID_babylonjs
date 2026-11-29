import { heroKit, type HeroKit, type RaidHero } from '../../../game/raid/heroes/hero-id.ts';
import type { RaidAction } from '../../../game/raid/raid-view.ts';

export type RaidAttackVisual =
  'physical' | 'magic' | 'fire' | 'poison' | 'ice' | 'lightning' | 'heal' | 'support';

/** Describes the effect at this stage. The original damage category is independent of its appearance. */
export interface RaidAttackEffect {
  readonly visual: RaidAttackVisual;
  readonly damage: 'physical' | 'magic' | 'none' | 'unconfirmed';
}

interface AttackContext {
  readonly shieldMode?: boolean;
  /** Set only when this particular recipient is friendly, including a self-heal. */
  readonly allied?: boolean;
  readonly stage?: 'cast' | 'hit' | 'periodic';
}

interface SkillEffects {
  readonly hit: RaidAttackEffect;
  readonly cast?: RaidAttackEffect;
  readonly allied?: RaidAttackEffect;
  readonly periodic?: RaidAttackEffect;
}
type Slot = RaidAttackEffect | SkillEffects;
type Loadout = readonly [basic: RaidAttackEffect, q: Slot, w: Slot, e: Slot, r: Slot];

const physical = { visual: 'physical', damage: 'physical' } as const;
const magic = { visual: 'magic', damage: 'magic' } as const;
const fire = { visual: 'fire', damage: 'magic' } as const;
const poison = { visual: 'poison', damage: 'magic' } as const;
const ice = { visual: 'ice', damage: 'magic' } as const;
const lightning = { visual: 'lightning', damage: 'magic' } as const;
const heal = { visual: 'heal', damage: 'none' } as const;
const support = { visual: 'support', damage: 'none' } as const;

// The GM skill tables identify skill damage but do not classify each hero's ordinary attack.
const weapon = { visual: 'physical', damage: 'unconfirmed' } as const;
const spell = { visual: 'magic', damage: 'unconfirmed' } as const;
const flame = { visual: 'fire', damage: 'unconfirmed' } as const;
const frost = { visual: 'ice', damage: 'unconfirmed' } as const;
const spark = { visual: 'lightning', damage: 'unconfirmed' } as const;

// Slot order matches the in-game rack. Delayed fields and conditional attacks resolve only on
// actual hits. Guide article numbers, divergences and reconstruction choices are in ATTACK-EFFECTS.md.
const loadouts: Record<HeroKit, Loadout> = {
  hammer: [weapon, physical, magic, physical, magic],
  longshot: [weapon, physical, physical, magic, physical],
  flare: [flame, fire, fire, fire, fire],
  alice: [
    spell,
    magic,
    { hit: magic, allied: heal },
    { hit: magic, allied: support },
    { hit: magic, allied: heal },
  ],
  hof: [
    weapon,
    { cast: support, hit: physical },
    { cast: support, hit: ice },
    { cast: support, hit: lightning },
    { cast: support, hit: magic },
  ],
  kali: [
    weapon,
    physical,
    { cast: support, hit: poison },
    { hit: magic, allied: support },
    physical,
  ],
  kaiken: [weapon, magic, magic, magic, magic],
  abyss: [spell, magic, magic, { cast: support, hit: magic }, magic],
  froze: [
    frost,
    ice,
    { cast: support, hit: ice, allied: support },
    { cast: support, hit: ice },
    ice,
  ],
  magnus: [weapon, physical, { cast: support, hit: magic }, support, support],
  swift: [weapon, magic, physical, physical, magic],
  rildin: [weapon, physical, { cast: support, hit: physical }, support, support],
  jade: [
    spark,
    support,
    { hit: lightning, allied: support },
    { hit: lightning, allied: support },
    lightning,
  ],
  theresa: [weapon, heal, physical, magic, { hit: magic, allied: heal }],
  drizz: [weapon, magic, physical, physical, physical],
  vallet: [
    weapon,
    physical,
    physical,
    { cast: support, hit: magic },
    { hit: physical, periodic: { visual: 'physical', damage: 'magic' } },
  ],
  freesia: [
    spell,
    { hit: poison, allied: heal },
    { hit: magic, allied: support },
    { cast: support, hit: magic },
    { cast: support, hit: magic },
  ],
  // Practice kits have no original skill guide or original damage category.
  rend: [weapon, { hit: weapon, allied: heal }, weapon, flame, { hit: weapon, allied: heal }],
  bastion: [
    weapon,
    { hit: weapon, allied: support },
    weapon,
    spell,
    { hit: spell, allied: support },
  ],
  rime: [frost, frost, frost, frost, frost],
};

// The simulation also deals a hit on taunt. The guide describes only forced targeting.
// A magnetic field cast before switching modes can still tick during shield mode.
const magnusShield: Loadout = [
  weapon,
  physical,
  { cast: support, hit: weapon, periodic: magic },
  heal,
  support,
];

export function raidAttackEffect(
  hero: RaidHero,
  skill: RaidAction['skill'],
  context?: AttackContext,
): RaidAttackEffect {
  const kit = heroKit(hero);
  const loadout = kit === 'magnus' && context?.shieldMode ? magnusShield : loadouts[kit];
  const effect = skill === 'basic' ? loadout[0] : loadout[skill + 1]!;
  if (!('hit' in effect)) return effect;
  if (context?.allied && effect.allied) return effect.allied;
  if (context?.stage === 'cast' && effect.cast) return effect.cast;
  if (context?.stage === 'periodic' && effect.periodic) return effect.periodic;
  return effect.hit;
}
