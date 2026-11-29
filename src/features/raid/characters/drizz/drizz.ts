import { RAID_JUMP_TICKS } from '../../../../game/raid/movement/runner-motion.ts';
import { grasp, stats } from './tuning.ts';
import { actionLocked, slow } from '../../../../game/raid/combat/raid-control.ts';
import { RaidEffectKind } from '../../../../game/raid/combat/raid-effect-kind.ts';
import { distance } from '../../../../game/raid/raid-rules.ts';
import { shot } from '../../../../game/raid/heroes/archive-skills.ts';
import { projectile, sweep } from '../../../../game/raid/skills/skill-effects.ts';
import { defineHero, type HeroEvents } from '../../../../game/raid/heroes/hero-definition.ts';

const darkHand: HeroEvents = {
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

export const drizz = defineHero(stats, () => darkHand, [
  projectile(grasp, { powerScale: 2, forcedMotion: { kind: RaidEffectKind.Pull } }),
  sweep({ powerScale: 3, forcedMotion: { kind: RaidEffectKind.KnockUp, ticks: RAID_JUMP_TICKS } }),
  {
    kind: 'pulse',
    requiresJump: true,
    attack: {
      kind: 'area',
      on: 'cast',
      area: { kind: 'circle', radius: 6 },
      hit: { powerScale: 3, control: [slow(30, 8)] },
    },
    apply(combat, cast) {
      combat.self.jumping = 0;
      combat.record(cast.skill, combat.self, 'ground');
    },
  },
  shot({ powerScale: 6 }, [0], false, 15),
]);
