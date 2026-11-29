import { slow, stun } from '../../../../game/raid/combat/raid-control.ts';
import { RAID_HZ } from '../../../../game/raid/raid-rules.ts';
import type { RaidRunner, Skill } from '../../../../game/raid/raid-view.ts';
import { noAttack } from '../../../../game/raid/skills/attack-rule.ts';
import { sweep } from '../../../../game/raid/skills/skill-effects.ts';
import type { HeroSkill } from '../../../../game/raid/skills/skill-rule.ts';
import type { Frostbite } from './frostbite.ts';
import { frozeTuning } from './tuning.ts';

const { passive, q, w, e, r } = frozeTuning;
const hasCrystals = (skill: Skill) => (runner: RaidRunner) =>
  (runner.heroView.iceCrystals ?? 0) >= passive.crystalCost[skill];

export const frozeSkills = {
  q: {
    kind: 'target',
    range: q.rangeMetres,
    attack: {
      kind: 'homing',
      speed: q.metresPerSecond,
      hit: { powerScale: q.powerScale, control: [slow(q.slowTicks, q.slowPercent)] },
    },
    cooldownTicks: q.cooldownTicks,
    available: hasCrystals(0),
  },
  w: {
    kind: 'target',
    range: w.rangeMetres,
    allowAlly: true,
    attack: noAttack,
    cooldownTicks: w.cooldownTicks,
    available: hasCrystals(1),
    movement: {
      kind: 'blink',
      plan(combat, cast) {
        const facing = combat.facing(cast.target);
        return {
          x: cast.point.x - w.behindTargetMetres * Math.sin(facing),
          z: cast.point.z - w.behindTargetMetres * Math.cos(facing),
        };
      },
    },
    apply(combat, cast, state) {
      combat.self.basic = Math.max(combat.self.basic, w.basicRecoveryTicks);
      if ((state.chilledUntil.get(cast.target) ?? 0) > combat.tick())
        combat.strike(
          cast.target,
          { powerScale: w.powerScale, control: [slow(w.slowTicks, w.slowPercent)] },
          cast.skill,
          true,
        );
    },
  },
  e: {
    kind: 'pulse',
    attack: noAttack,
    available: hasCrystals(2),
    apply(combat, cast, state) {
      state.view.guardUntil = combat.tick() + e.guardTicks;
      combat.record(cast.skill, combat.self);
      if (combat.rulesVersion >= 42)
        return e.cooldownSeconds[(combat.self.rageLoadout.iceShieldRank ?? 1) - 1]! * RAID_HZ;
    },
  },
  r: sweep(
    {
      powerScale: r.powerScale,
      control: [stun(r.stunTicks), slow(r.slowTicks, r.slowPercent, r.stunTicks)],
    },
    { kind: 'circle', radius: r.radiusMetres },
  ),
} satisfies Record<'q' | 'w' | 'e' | 'r', HeroSkill<Frostbite>>;
