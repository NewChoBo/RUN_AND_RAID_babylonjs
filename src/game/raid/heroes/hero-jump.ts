import { raidAirMovementAt, type RaidJumpBehavior } from '../movement/air-movement.ts';
import { raidJetAt } from '../movement/jet-jump.ts';
import type { RaidHero } from './hero-id.ts';

export function raidHeroJump(hero: RaidHero, tickRate: number): RaidJumpBehavior | undefined {
  if (hero === 'longshot') return raidAirMovementAt(tickRate).createJump(2);
  if (hero === 'hof') return raidJetAt(tickRate).behavior;
  if (hero === 'alice')
    return {
      ...raidAirMovementAt(tickRate).createJump(),
      blocked: (runner) => !!runner.heroView.orbTicks,
    };
  if (hero === 'kaiken')
    return { ...raidAirMovementAt(tickRate).createJump(), blocked: (runner) => !!runner.spin };
}
