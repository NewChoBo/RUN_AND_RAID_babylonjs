import { t } from '#content/locales/locale.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import type { HeroKit } from '#game/heroes/hero-id.ts';

/** The skill slots in button order. A skill button carries its slot as `data-skill`. */
export const skillSlots = ['pulse', 'bolt', 'field', 'fury'] as const;

const nameKeys = ['Pulse', 'Bolt', 'Field', 'Fury'] as const;

/** The name of the skill a kit has in a slot. */
export const kitSkillName = (kit: HeroKit, slot: Skill) => t('raid', `${kit}${nameKeys[slot]}`);
