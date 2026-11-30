import { createRaidJump, type RaidJumpBehavior } from '../movement/air-movement.ts';
import { raidJetJump } from '../movement/jet-jump.ts';
import type { RaidHero } from './hero-id.ts';

const defaultJump = createRaidJump();
const overrides: Partial<Record<RaidHero, RaidJumpBehavior>> = {
  longshot: createRaidJump(2),
  hof: raidJetJump,
  alice: { ...defaultJump, blocked: (runner) => !!runner.heroView.orbTicks },
  kaiken: { ...defaultJump, blocked: (runner) => !!runner.spin },
};

export function raidHeroJump(hero: RaidHero) {
  return overrides[hero];
}
