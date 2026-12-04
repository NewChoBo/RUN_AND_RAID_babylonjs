import { authoredCombatHz } from '../../session/tick-time.ts';
import { standardJumpTicks } from '../../combat/air-timing.ts';
import { grasp, stats } from './tuning.ts';
import { actionLocked, slow } from '../../combat/crowd-control.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import { shot } from '../archive-skills.ts';
import { projectile, sweep } from '../../combat/skill-effects.ts';
import { defineHero, type HeroEvents } from '../hero-definition.ts';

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
    if (point && distance(center, point) <= stats.reach)
      c.strike(target, { powerScale: 6, piercesShield: true }, 3);
  },
  onOutgoingHit(combat, hit, victim) {
    return victim && combat.height(victim) > 0 ? Math.round(hit.amount * 1.1) : hit.amount;
  },
  resistsControl(runner) {
    return runner.dash?.skill === 3;
  },
};

export const drizz = defineHero('drizz', {
  stats,
  create: () => darkHand,
  skills: [
    projectile(grasp, { powerScale: 2, forcedMotion: { kind: CombatEffectKind.Pull } }),
    sweep(
      {
        powerScale: 3,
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
        hit: { powerScale: 3, control: [slow(30, 8)] },
      },
      apply(combat, cast) {
        combat.self.jumping = 0;
        combat.record(cast.skill, combat.self, 'ground');
      },
    },
    shot({ powerScale: 6 }, [0], false, 15),
  ],
});
