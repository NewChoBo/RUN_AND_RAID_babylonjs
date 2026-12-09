import type { RageLoadout } from '#game/combat/combat-loadout.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

/** A loadout field that carries the rank of one skill. */
interface RankField {
  readonly field: 'counterRank' | 'iceShieldRank';
  readonly skill: Exclude<Skill, 3>;
}
/** A loadout switch that fills the rage meter faster. A skin option with `skinEffect` sets it. */
interface RageBonusField {
  readonly field: 'swiftRageBonus';
  readonly percent: number;
  readonly skinEffect: string;
}
interface HeroLoadoutFields {
  readonly rank?: RankField;
  readonly rageBonus?: RageBonusField;
}

// The Bunny Girl option originally granted +10%. The June 17 patch doubled skin options.
export const swiftRageBonusPercent = 20;

/**
 * Loadout fields that belong to one hero. Match records, replays and room messages store them
 * under these names, so the names stay; code reads this table instead of naming the hero.
 */
export const heroLoadoutFields: Partial<Record<HeroId, HeroLoadoutFields>> = {
  rildin: { rank: { field: 'counterRank', skill: 1 } },
  froze: { rank: { field: 'iceShieldRank', skill: 2 } },
  swift: {
    rageBonus: { field: 'swiftRageBonus', percent: swiftRageBonusPercent, skinEffect: 'rage' },
  },
};

const owned = Object.values(heroLoadoutFields);
const rankFields = owned.flatMap(({ rank }) => (rank ? [rank] : []));

/** The rank a record stored for this skill slot in a hero's own field, before `ranks` existed. */
export function storedSkillRank(loadout: RageLoadout, skill: Exclude<Skill, 3>) {
  for (const rank of rankFields) if (rank.skill === skill) return loadout[rank.field];
  return undefined;
}

/** What a loadout field holds for this hero, or undefined when the hero does not own it. */
export function heroLoadoutField(hero: HeroId, key: string): 'rank' | 'rageBonus' | undefined {
  const fields = heroLoadoutFields[hero];
  return fields?.rank?.field === key
    ? 'rank'
    : fields?.rageBonus?.field === key
      ? 'rageBonus'
      : undefined;
}
/** Whether some hero owns this loadout field. */
export const isHeroLoadoutField = (key: string) =>
  owned.some(({ rank, rageBonus }) => rank?.field === key || rageBonus?.field === key);
