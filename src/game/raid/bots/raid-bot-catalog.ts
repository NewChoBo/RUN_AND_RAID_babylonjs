import { frozeBot } from './policies/froze.ts';
import { hofBot } from './policies/hof.ts';
import { jadeBot } from './policies/jade.ts';
import { longshotBot } from './policies/longshot.ts';
import { heroKit, type HeroKit, type RaidHero } from '../heroes/hero-id.ts';
import type { RaidBotPolicy } from './raid-bot-policy.ts';

const policies: Readonly<Partial<Record<HeroKit, RaidBotPolicy>>> = {
  froze: frozeBot,
  hof: hofBot,
  jade: jadeBot,
  longshot: longshotBot,
};

export function raidBotPolicy(hero: RaidHero) {
  return policies[heroKit(hero)];
}
