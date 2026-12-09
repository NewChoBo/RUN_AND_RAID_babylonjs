import { officialAmount } from '../../combat/skill-amount.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';
import { standardJumpTicks } from '../../combat/movement/air-timing.ts';
import { grasp, stats } from './tuning.ts';
import { actionLocked, slow } from '../../combat/crowd-control.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import { shot } from '../archive-skills.ts';
import { projectile, sweep } from '../../combat/skills/skill-effects.ts';
import { defineHero, type HeroEvents } from '../hero-definition.ts';

const fistHit = { ...officialAmount(370, 0.5), piercesShield: true } as const;

const darkHand: HeroEvents = {
  releaseSounds: { basic: 'void', q: 'void', w: 'hammer', e: 'hammer', r: 'hammer' },
  onProjectileContact(c, target, skill) {
    if (skill !== 3) return false;
    const point = c.position(target);
    if (point && !c.self.respawn && !c.self.dash && !c.self.leap && !actionLocked(c.self))
      c.dash(skill, point, 6, { target });
    return true;
  },
  onDashEnd(c, center, target) {
    if (target === undefined) return;
    const point = c.position(target, center);
    if (point && distance(center, point) <= stats.reach) {
      // The grasp's own hit scale, so a power that strengthens R strengthens the strike.
      const attack = c.skillRule(3).attack as { hit?: { powerScale: number } };
      c.strike(target, { ...fistHit, powerScale: attack.hit?.powerScale ?? 1 }, 3);
    }
  },
  passiveStats: () => ({ armor: -3.5, magicResistance: -3.5 }),
  // Shadow cleave: 10% more against a target in the air.
  targetDamage: [{ percent: 10, target: 'airborne' }],
  resistsControl(combatant) {
    return combatant.dash?.skill === 3;
  },
};

export const drizz = defineHero('drizz', {
  stats,
  create: () => darkHand,
  // R grabs the first body it meets and dashes to it: going through bodies means nothing.
  withoutPowers: ['drizz:r-pierce'],
  skills: [
    projectile(grasp, {
      ...officialAmount([125, 150, 175, 200], 0, 0.8),
      forcedMotion: { kind: CombatEffectKind.Pull },
    }),
    sweep(
      {
        ...officialAmount([130, 160, 190, 220], 0.5),
        forcedMotion: {
          kind: CombatEffectKind.KnockUp,
          ticks: standardJumpTicks(authoredCombatHz),
        },
      },
      { kind: 'circle', radius: 2 },
    ),
    {
      kind: 'pulse',
      requiresJump: true,
      attack: {
        kind: 'area',
        on: 'cast',
        area: { kind: 'circle', radius: 3 },
        hit: { ...officialAmount([110, 125, 140, 155], 0.3), control: [slow(30, [8, 10, 12, 14])] },
      },
      apply(combat, cast) {
        combat.self.jumping = 0;
        combat.record(cast.skill, combat.self, 'ground');
      },
    },
    shot(fistHit, [0], false, 15),
  ],
});
