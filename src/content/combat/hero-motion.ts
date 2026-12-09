import type { Skill } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { orbDurationSeconds } from '#game/heroes/alice/tuning.ts';
import { hammerTuning } from '#game/heroes/hammer/tuning.ts';
import { attackTiming } from './attack-timing.ts';

interface HeroMotionProfile {
  /** How long a cast keeps its facing, indexed by skill slot. */
  readonly castFacingTicks?: readonly number[];
  /** Track where the thrown prop hits so its landing follows the target. */
  readonly homingImpactSkill?: Skill;
  readonly castClips?: readonly [string, string, string, string];
  readonly continueLeapSkill?: Skill;
  readonly comboClipPrefix?: string;
  readonly dashCastClip?: string;
  readonly dashOnlySkill?: Skill;
  readonly finisher?: { skill: Skill; clip: string };
  readonly fittedSpin?: { skill: Skill; seconds: number };
  readonly fullBodyAttacks?: readonly (Skill | 'basic')[];
  readonly finishBeforeAutoBasic?: readonly Skill[];
  readonly shield?: { basic: string; run: string; jump: string; dash: string };
  readonly jet?: { rise: string; fall: string };
  readonly sustained?: { clip: string; intro: string; seconds: number };
}

const profiles: Partial<Record<HeroId, HeroMotionProfile>> = {
  alice: { sustained: { clip: 'orbLoop', intro: 'fury', seconds: orbDurationSeconds } },
  hammer: {
    homingImpactSkill: 3,
    continueLeapSkill: 1,
    fittedSpin: { skill: 2, seconds: hammerTuning.e.durationSeconds },
  },
  hof: {
    castClips: ['pulse', 'pulse', 'pulse', 'pulse'],
    jet: { rise: 'jetRise', fall: 'jetFall' },
  },
  kali: { fullBodyAttacks: ['basic', 0] },
  kaiken: {
    castFacingTicks: attackTiming.kaiken.swordEnd,
    finisher: { skill: 2, clip: 'fullMoonEnd' },
  },
  longshot: { dashOnlySkill: 2 },
  magnus: {
    // Both shields animate from the rig root, independently of the pelvis and hands.
    fullBodyAttacks: ['basic', 0, 1, 2, 3],
    dashCastClip: 'pulse',
    shield: { basic: 'shieldBasic', run: 'shieldRun', jump: 'shieldJump', dash: 'shieldCharge' },
  },
  rildin: { comboClipPrefix: 'slash', finishBeforeAutoBasic: [0] },
  swift: { finishBeforeAutoBasic: [3] },
};

const defaultMotion: HeroMotionProfile = {};

export function heroMotionProfile(hero: HeroId): HeroMotionProfile {
  return profiles[hero] ?? defaultMotion;
}
