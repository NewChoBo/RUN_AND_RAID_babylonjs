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
  magnus: ({ runner, distance }) =>
    runner.heroView.shieldMode
      ? { skills: { 0: { eligible: distance <= 4, aim: { kind: 'toward' } } } }
      : {},
};

export function raidBotPolicy(hero: RaidHero) {
  return policies[heroKit(hero)];
}
