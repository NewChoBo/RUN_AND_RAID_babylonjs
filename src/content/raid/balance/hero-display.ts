import {
  heroKit,
  type RaidHero,
  type HeroKit,
  type ORIGINAL_HERO_IDS,
} from '#game/raid/heroes/hero-id.ts';
import type { Skill } from '#game/raid/raid-view.ts';
import { SKILL_COOLDOWNS } from '#game/raid/raid-rules.ts';
import { stats as bastion } from '#game/raid/characters/bastion/tuning.ts';
import { stats as rend } from '#game/raid/characters/rend/tuning.ts';
import { stats as rime } from '#game/raid/characters/rime/tuning.ts';
import { frozeTuning } from '#game/raid/characters/froze/tuning.ts';
import { hammerTuning } from '#game/raid/characters/hammer/tuning.ts';
import { hofTuning } from '#game/raid/characters/hof/tuning.ts';
import { shadow } from '#game/raid/characters/kali/tuning.ts';
import { crescent, fullMoon, risingMoon } from '#game/raid/characters/kaiken/tuning.ts';
import {
  scatter,
  arrowRain,
  rollingShot,
  piercing,
} from '#game/raid/characters/longshot/tuning.ts';
import { advance } from '#game/raid/characters/rildin/tuning.ts';
import { chartStats, freesiaStats, magnusStats, raidAdjustedBasicStats } from './base-stats.ts';
import { magnusUltimateCooldown, matchedCooldownTicks } from './skill-cooldowns.ts';
import type { RaidBattleLoadout } from '../draft/draft-loadout.ts';
import type { RaidEquipmentModifiers } from '../draft/equipment.ts';

const baseStats = {
  ...chartStats,
  freesia: freesiaStats,
  magnus: magnusStats,
  rend,
  bastion,
  rime,
};
const placement = hofTuning.placement.rangeMetres;
const skillRange = {
  hammer: [0, hammerTuning.w.rangeMetres, 0, hammerTuning.r.rangeMetres],
  longshot: [scatter.reach, arrowRain.range, rollingShot.range, piercing.reach],
  flare: [20, 0, 10, 15],
  alice: [0, 15, 15, 0],
  hof: [placement, placement, placement, 0],
  kali: [0, 0, shadow.stepRange, shadow.bladeRange],
  kaiken: [crescent.reach, risingMoon.reach, fullMoon.range, 0],
  abyss: [11, 15, 0, 12],
  froze: [frozeTuning.q.rangeMetres, frozeTuning.w.rangeMetres, 0, 0],
  magnus: [0, 0, 0, 0],
  swift: [15, 12, 12, 8],
  rildin: [0, 0, advance.reach, 0],
  jade: [15, 0, 0, 0],
  theresa: [0, 5, 0, 0],
  drizz: [14, 0, 0, 15],
  vallet: [10, 6, 0, 20],
  freesia: [15, 15, 0, 15],
} as const satisfies Record<
  (typeof ORIGINAL_HERO_IDS)[number],
  readonly [number, number, number, number]
>;

const skillCooldown: Partial<Record<HeroKit, Partial<Record<Skill, number>>>> = {
  froze: { 0: frozeTuning.q.cooldownTicks, 1: frozeTuning.w.cooldownTicks },
  kali: { 3: shadow.bladeInterval },
  magnus: { 3: magnusUltimateCooldown },
};

export const raidDisplaySkillRange = (hero: keyof typeof skillRange, skill: Skill) =>
  skillRange[hero][skill];

export const raidDisplayStats = (hero: RaidHero, modifiers: RaidEquipmentModifiers) =>
  raidAdjustedBasicStats(baseStats[heroKit(hero)], modifiers);

export const raidDisplaySkillCooldown = (
  hero: RaidHero,
  skill: Skill,
  loadout?: RaidBattleLoadout,
) =>
  matchedCooldownTicks(hero, skill, skill === 3 ? 1 : loadout?.ranks?.[skill]) ??
  skillCooldown[heroKit(hero)]?.[skill] ??
  SKILL_COOLDOWNS[skill];
