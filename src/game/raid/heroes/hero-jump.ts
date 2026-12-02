import { raidAirMovementAt, type RaidJumpBehavior } from '../movement/air-movement.ts';
import { raidJetAt } from '../movement/jet-jump.ts';
import type { RaidHero } from './hero-id.ts';

const overridesByRate = new Map<number, Partial<Record<RaidHero, RaidJumpBehavior>>>();

export function raidHeroJump(hero: RaidHero, tickRate: number): RaidJumpBehavior | undefined {
  let overrides = overridesByRate.get(tickRate);
  if (!overrides) {
    const air = raidAirMovementAt(tickRate);
    const standard = air.createJump();
    overrides = {
      longshot: air.createJump(2),
      hof: raidJetAt(tickRate).behavior,
      alice: { ...standard, blocked: (runner) => !!runner.heroView.orbTicks },
      kaiken: { ...standard, blocked: (runner) => !!runner.spin },
    };
    overridesByRate.set(tickRate, overrides);
  }
  return overrides[hero];
}
