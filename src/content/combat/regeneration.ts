import type { Regeneration } from '#game/combat/regeneration.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';

/**
 * Health regeneration grades from the cafe's stat chart (3424), which publishes bars, not values.
 * Patches moved it by a few points (Rildin −3 and +3, Alice +5) without a unit. A grade regains
 * this share of full health a second, estimated from the restoration's scale of the original
 * numbers (about 0.3). docs/original/OFFICIAL-GUIDE.md#캐릭터-기본-능력치
 */
const percentPerSecond = { 2: 0.3, 3: 0.4, 4: 0.5, 5: 0.6 } as const;

const grades: Record<string, keyof typeof percentPerSecond> = {
  hammer: 3,
  longshot: 2,
  flare: 2,
  hof: 2,
  alice: 2,
  kali: 4,
  kaiken: 3,
  abyss: 2,
  froze: 4,
  magnus: 5,
  swift: 3,
  rildin: 2,
  jade: 3,
  theresa: 3,
  drizz: 3,
  vallet: 2,
  // Not on the chart; a support like Alice.
  freesia: 2,
};

/** Five times faster after five seconds without damage. */
const rest = { restAfterSeconds: 5, restMultiplier: 5 } as const;

/**
 * Holy Aura (guide 5737): allies in the aura regain 75% of Alice's own regeneration too. The
 * guide's "범위 10m" is the aura's diameter.
 */
const auras: Record<string, Regeneration['aura']> = {
  alice: { share: 0.75, radius: 5 },
};

export type RegenerationGrade = keyof typeof percentPerSecond;

const unpublishedRegenKits = new Set<string>(['freesia']);

/** A hero's regeneration chart grade; heroes not on chart 3424 report `published: false`. */
export function heroRegenerationGrade(hero: HeroId): {
  readonly grade: RegenerationGrade;
  readonly published: boolean;
} {
  const kit = heroKit(hero);
  const grade = grades[kit];
  return {
    grade: grade ?? 3,
    published: grade !== undefined && !unpublishedRegenKits.has(kit),
  };
}

/** A hero's regeneration; heroes playing a borrowed kit use the kit's. */
export function heroRegeneration(hero: HeroId): Regeneration {
  const kit = heroKit(hero);
  const aura = auras[kit];
  return {
    percentPerSecond: percentPerSecond[grades[kit] ?? 3],
    ...rest,
    ...(aura && { aura }),
  };
}
