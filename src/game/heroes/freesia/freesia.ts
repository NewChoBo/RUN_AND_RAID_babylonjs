import { freesiaStats } from '#content/raid/balance/base-stats.ts';
import { defineHero, type HeroCombat, type HeroEvents } from '../hero-definition.ts';
import { RAID_HZ } from '../../raid/raid-rules.ts';
import type { SkillCast } from '../../combat/skill-rule.ts';
import { blind, slow } from '../../raid/combat/raid-control.ts';
import type { RaidPoint, Skill } from '../../raid/raid-view.ts';
import { field, bolt } from '../../combat/skill-effects.ts';

const flowerGrace = { magicResistancePerPower: 0.25 } as const;
type PlantedEffect = RaidPoint & { skill: Skill; tick: number; radius: number };

class Freesia implements HeroEvents {
  readonly releaseSounds = { basic: 'spark', q: 'spark', w: 'ward', e: 'ward', r: 'void' } as const;
  readonly view = { concealedUntil: 0 };
  decoy?: PlantedEffect;
  traps: PlantedEffect[] = [];
  defenseModifiers(c: HeroCombat) {
    if (c.self.hero === 'freesia')
      return { magicResistance: c.stats.power * flowerGrace.magicResistancePerPower };
  }
  onBeforeHits(c: HeroCombat) {
    if (this.decoy && c.tick() - this.decoy.tick >= 2 * RAID_HZ) {
      const point = c.groundPointAfter(this.decoy, 2 * RAID_HZ);
      for (const id of c.damageTargets(point, this.decoy.radius))
        c.strike(id, { powerScale: 3 }, this.decoy.skill);
      this.decoy = undefined;
    }
    this.traps = this.traps.filter((trap) => {
      const point = c.groundPointAfter(trap, c.tick() - trap.tick);
      const targets = c.damageTargets(point, trap.radius);
      if (!targets.length) return c.groundAreaActive(point, trap.radius);
      for (const id of targets)
        c.strike(id, { powerScale: 5, control: [slow(3 * RAID_HZ, 30)] }, trap.skill);
      return false;
    });
  }
}
export const freesia = defineHero('freesia', {
  basicDelivery: { kind: 'homing', speed: 45 },
  stats: freesiaStats,
  create: () => new Freesia(),
  skills: {
    q: {
      ...field(
        { powerScale: 2 },
        { count: 3, intervalTicks: RAID_HZ, effect: { kind: 'healAllies', powerScale: 1 } },
        { kind: 'circle', radius: 6 },
      ),
      apply(c: HeroCombat, cast: SkillCast<'field'>) {
        c.placeField(cast.skill, cast.point, cast.radius, {
          count: 3,
          intervalTicks: RAID_HZ,
          effect: { kind: 'damageEnemies', hit: { powerScale: 1 } },
        });
        c.record(cast.skill, cast.point, 'ground');
      },
    },
    w: {
      ...bolt({ powerScale: 2, control: [blind(75)] }, { range: 15 }),
      allowAlly: 'includingSelf',
      allyEffect: 'barrier',
      apply(c: HeroCombat, cast: SkillCast<'target'>) {
        if (typeof cast.target === 'number' && c.ally(cast.target)) {
          c.barrier(cast.target, 12, 75);
          c.guardControl(cast.target, 75);
        }
        c.record(cast.skill, cast.point);
      },
    },
    e: {
      kind: 'pulse',
      attack: { kind: 'none', area: { kind: 'circle', radius: 3 } },
      apply(c, cast, state) {
        state.decoy = { ...cast.point, skill: cast.skill, tick: c.tick(), radius: cast.radius };
        state.view.concealedUntil = c.tick() + 2 * RAID_HZ;
        c.record(cast.skill, c.self, 'ground');
      },
    },
    r: {
      kind: 'field',
      range: 15,
      attack: { kind: 'none', area: { kind: 'circle', radius: 5 } },
      apply(c, cast, state) {
        state.traps.push({ ...cast.point, skill: cast.skill, tick: c.tick(), radius: cast.radius });
        c.record(cast.skill, cast.point, 'ground');
      },
    },
  },
});
