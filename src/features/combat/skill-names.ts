import { t } from '#content/locales/locale.ts';
import type { TranslationKey } from '#content/locales/resources.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import type { HeroKit } from '#game/heroes/hero-id.ts';

/** The skill slots in button order. A skill button carries its slot as `data-skill`. */
export const skillSlots = ['pulse', 'bolt', 'field', 'fury'] as const;

const nameKeys = ['Pulse', 'Bolt', 'Field', 'Fury'] as const;

const alternateNameKeys: Partial<
  Record<
    HeroKit,
    readonly [
      TranslationKey<'combat'>,
      TranslationKey<'combat'>,
      TranslationKey<'combat'>,
      TranslationKey<'combat'>,
    ]
  >
> = {
  magnus: ['magnusCharge', 'magnusTaunt', 'magnusCry', 'magnusBattle'],
};

/** The name of the skill a kit has in a slot (or its alternate stance when `shieldMode` is true). */
export const kitSkillName = (kit: HeroKit, slot: Skill, shieldMode = false) => {
  const alternate = shieldMode ? alternateNameKeys[kit]?.[slot] : undefined;
  return t('combat', alternate ?? `${kit}${nameKeys[slot]}`);
};
