import {
  defineHero,
  type CombatRead,
  type HeroCombat,
  type HeroEvents,
} from '../../../../game/raid/heroes/hero-definition.ts';
import { chartStats } from '../../../../content/raid/balance/base-stats.ts';
import { distance, RAID_HZ } from '../../../../game/raid/raid-rules.ts';
import { stun } from '../../../../game/raid/combat/raid-control.ts';
import { RaidEffectKind } from '../../../../game/raid/combat/raid-effect-kind.ts';
import { sweep } from '../../../../game/raid/skills/skill-effects.ts';
import { raidRoadTravel } from '../../../../game/raid/movement/runner-motion.ts';
import type { RaidRunner, Skill } from '../../../../game/raid/raid-view.ts';
import type { HeroSkill } from '../../../../game/raid/skills/skill-rule.ts';

const holyArmor = { radius: 12, magicResistance: 8 } as const;

class Theresa implements HeroEvents {
  healingAura?: { skill: Skill; ticks: number };
  magicResistanceAura(c: CombatRead, recipient: RaidRunner) {
    return c.self.hero === 'theresa' && distance(c.self, recipient) <= holyArmor.radius
      ? holyArmor.magicResistance
      : 0;
  }
  onBeforeHits(c: HeroCombat) {
    const aura = this.healingAura;
    if (aura?.ticks && --aura.ticks % RAID_HZ === 0) {
      for (const ally of c.allies(c.self, 6)) if (ally !== c.self.slot) c.heal(ally, c.stats.power);
      for (const enemy of c.enemies(c.self, 6))
        c.strike(enemy, { powerScale: 1.5, recurring: true }, aura.skill);
    }
  }
}

const shieldCharge = {
  kind: 'target',
  range: 5,
  attack: {
    kind: 'direct',
    on: 'dashEnd',
    contactRange: 2.2,
    hit: { powerScale: 3, control: [stun(Math.ceil(0.75 * RAID_HZ))] },
  },
  movement: {
    kind: 'dash',
    plan(c, cast) {
      const gap = distance(c.self, cast.point);
      const ticks = Math.max(1, Math.ceil((14 * gap) / 5));
      const travel = Math.max(0, gap - 0.65) / Math.max(gap, 0.001);
      const point = {
        x: c.self.x + (cast.point.x - c.self.x) * travel,
        z: c.self.z + (cast.point.z - c.self.z) * travel + raidRoadTravel(ticks),
      };
      return { point, ticks };
    },
  },
} satisfies HeroSkill<unknown, 'target'>;

export const theresa = defineHero(
  { ...chartStats.theresa, power: 10, radius: 3 },
  () => new Theresa(),
  {
    q: {
      kind: 'pulse',
      attack: { kind: 'none', area: { kind: 'circle', radius: 6 } },
      apply(c, cast) {
        for (const ally of c.allies(c.self, 6)) c.heal(ally, ally === c.self.slot ? 28 : 14);
        c.record(cast.skill, c.self, 'ground');
      },
    },
    w: shieldCharge,
    e: sweep({ powerScale: 3, forcedMotion: { kind: RaidEffectKind.KnockUp, ticks: RAID_HZ } }),
    r: {
      kind: 'pulse',
      attack: { kind: 'none', area: { kind: 'circle', radius: 6 } },
      apply(c, cast, state) {
        state.healingAura = { skill: cast.skill, ticks: 5 * RAID_HZ };
        c.record(cast.skill, c.self, 'ground');
      },
    },
  },
);
