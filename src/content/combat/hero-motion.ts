import type { Skill } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { orbDurationSeconds } from '#game/heroes/alice/tuning.ts';

interface HeroMotionProfile {
  readonly castClips?: readonly [string, string, string, string];
  readonly continueLeapSkill?: Skill;
  readonly strideSkill?: Skill;
  readonly comboClipPrefix?: string;
  readonly dashCastClip?: string;
  readonly dashOnlySkill?: Skill;
  readonly finisher?: { skill: Skill; clip: string };
  readonly shield?: { basic: string; run: string; jump: string; dash: string };
  readonly jet?: { rise: string; fall: string };
  readonly sustained?: { clip: string; intro: string; seconds: number };
}

const profiles: Partial<Record<HeroId, HeroMotionProfile>> = {
  alice: { sustained: { clip: 'orbLoop', intro: 'fury', seconds: orbDurationSeconds } },
  hammer: { continueLeapSkill: 1 },
  hof: {
    castClips: ['pulse', 'pulse', 'pulse', 'pulse'],
    jet: { rise: 'jetRise', fall: 'jetFall' },
  },
  kaiken: { finisher: { skill: 2, clip: 'fullMoonEnd' } },
  longshot: { dashOnlySkill: 2 },
  magnus: {
    dashCastClip: 'pulse',
    shield: { basic: 'shieldBasic', run: 'shieldRun', jump: 'shieldJump', dash: 'shieldCharge' },
  },
  rildin: { comboClipPrefix: 'slash', strideSkill: 0 },
};

export function heroMotionProfile(hero: HeroId): HeroMotionProfile {
  return profiles[hero] ?? {};
}
