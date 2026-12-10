import { officialAmount, skillAmount } from '../../combat/skill-amount.ts';
import { fromLegacyHealth } from '../../combat/health-units.ts';
import {
  defineHero,
  type CombatRead,
  type HeroCombat,
  type HeroEvents,
} from '../hero-definition.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';
import { stun } from '../../combat/crowd-control.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { sweep } from '../../combat/skills/skill-effects.ts';
import type { CombatantView, Skill } from '../../combat/combat-state.ts';
import type { HeroSkill } from '../../combat/skills/skill-rule.ts';

const holyArmor = { radius: 6, magicResistance: 8 } as const;
// Allies receive half of what Theresa restores to herself (guide 5747).
const healingShout = {
  heal: officialAmount([125, 150, 175, 200], 0, 0.3),
  allyScale: 0.5,
} as const;
const healingAuraArea = { kind: 'circle', radius: 3 } as const;

class Theresa implements HeroEvents {
  readonly releaseSounds = {
    basic: 'hammer',
    q: 'ward',
    w: 'hammer',
    e: 'blade',
    r: 'ward',
  } as const;
  healingAura?: { skill: Skill; ticks: number; radius: number };
  magicResistanceAura(c: CombatRead, recipient: CombatantView) {
    return c.self.hero === 'theresa' && distance(c.self, recipient) <= holyArmor.radius
      ? holyArmor.magicResistance
      : 0;
  }
  onBeforeHits(c: HeroCombat) {
    const aura = this.healingAura;
    if (aura?.ticks && --aura.ticks % authoredCombatHz === 0) {
      c.recordAreaImpact(aura.skill, c.self, aura.radius);
      for (const ally of c.allies(c.self, aura.radius))
        if (ally !== c.self.slot)
          c.heal(ally, skillAmount(c.self, aura.skill, officialAmount(75, 0, 0.3)), aura.skill);
      for (const enemy of c.damageTargets(c.self, aura.radius))
        c.strike(enemy, { ...officialAmount(85, 0, 0.4), recurring: true }, aura.skill);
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
    hit: {
      ...officialAmount([80, 95, 110, 125], 0.5),
      // 0.75/1/1.25/1.5 s by rank (guide 5747), rounded up to whole ticks.
      control: [stun([23, 30, 38, 45])],
    },
  },
  movement: {
    kind: 'dash',
    plan(c, cast) {
      const gap = distance(c.self, cast.point);
      const ticks = Math.max(1, Math.ceil((14 * gap) / 5));
      const travel = Math.max(0, gap - 0.65) / Math.max(gap, 0.001);
      const point = {
        x: c.self.x + (cast.point.x - c.self.x) * travel,
        z: c.self.z + (cast.point.z - c.self.z) * travel,
      };
      return { point: c.groundPointAfter(point, -ticks), ticks };
    },
  },
} satisfies HeroSkill<unknown, 'target'>;

export const theresa = defineHero('theresa', {
  stats: { ...chartStats.theresa, power: 0, effectPower: fromLegacyHealth(10), radius: 3 },
  create: () => new Theresa(),
  skills: {
    q: {
      kind: 'pulse',
      attack: { kind: 'none', area: { kind: 'circle', radius: 3 } },
      apply(c, cast) {
        const amount = skillAmount(c.self, cast.skill, healingShout.heal);
        for (const ally of c.allies(cast.point, cast.radius))
          c.heal(
            ally,
            ally === c.self.slot ? amount : Math.round(amount * healingShout.allyScale),
            cast.skill,
          );
        c.record(cast.skill, c.self, 'ground');
      },
    },
    w: shieldCharge,
    e: sweep(
      {
        ...officialAmount([110, 125, 140, 155], 0, 0.7),
        forcedMotion: { kind: CombatEffectKind.KnockUp, ticks: authoredCombatHz },
      },
      { kind: 'circle', radius: 1.5 },
    ),
    r: {
      kind: 'pulse',
      attack: { kind: 'none', area: healingAuraArea },
      apply(c, cast, state) {
        state.healingAura = { skill: cast.skill, ticks: 5 * authoredCombatHz, radius: cast.radius };
        c.record(cast.skill, c.self, 'ground');
      },
    },
  },
});
