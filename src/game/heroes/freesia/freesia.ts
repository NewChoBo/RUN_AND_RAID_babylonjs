import { freesiaStats } from '#content/combat/hero-stats.ts';
import {
  defineHero,
  type HeroCombat,
  type HeroEvents,
  type PlantedArea,
} from '../hero-definition.ts';
import { authoredCombatHz, secondsToTicks } from '../../session/tick-time.ts';
import type { SkillCast } from '../../combat/skill-rule.ts';
import { blind, stackingSlow } from '../../combat/crowd-control.ts';
import { field, bolt } from '../../combat/skill-effects.ts';
import { startSkillCooldown } from '../../combat/skill-cooldowns.ts';

const flowerGrace = { magicResistancePerPower: 0.25 } as const;
const snare = {
  range: 15,
  radius: 5,
  recastSeconds: 3,
  hit: {
    powerScale: 5,
    control: [stackingSlow({ ticks: 3 * authoredCombatHz, percent: 30, defenseReduction: 10 })],
  },
} as const;

class Freesia implements HeroEvents {
  readonly releaseSounds = { basic: 'spark', q: 'spark', w: 'ward', e: 'ward', r: 'void' } as const;
  readonly view = { concealedUntil: 0, ultimateRecasts: 0, plantedTraps: [] as PlantedArea[] };
  private recastUntil = 0;
  decoy?: PlantedArea;
  private expireRecast(c: HeroCombat) {
    this.view.ultimateRecasts = 0;
    startSkillCooldown(c.self, 3, c.skillCooldown(3));
  }
  onTimersAdvanced(c: HeroCombat) {
    if (this.view.ultimateRecasts && c.tick() >= this.recastUntil) this.expireRecast(c);
  }
  onKnockout(c: HeroCombat) {
    if (this.view.ultimateRecasts) this.expireRecast(c);
  }
  plantTrap(c: HeroCombat, cast: SkillCast<'field'>) {
    this.view.plantedTraps.push({
      ...cast.point,
      skill: cast.skill,
      tick: c.tick(),
      radius: cast.radius,
    });
    c.record(cast.skill, cast.point, 'ground');
    if (this.view.ultimateRecasts) {
      this.view.ultimateRecasts = 0;
      return;
    }
    this.view.ultimateRecasts = 1;
    this.recastUntil = c.tick() + secondsToTicks(snare.recastSeconds, c.tickRate);
    return 0;
  }
  defenseModifiers(c: HeroCombat) {
    if (c.self.hero === 'freesia')
      return { magicResistance: c.stats.power * flowerGrace.magicResistancePerPower };
  }
  onBeforeHits(c: HeroCombat) {
    if (this.decoy && c.tick() - this.decoy.tick >= 2 * authoredCombatHz) {
      const point = c.groundPointAfter(this.decoy, 2 * authoredCombatHz);
      c.recordAreaImpact(this.decoy.skill, point, this.decoy.radius);
      for (const id of c.damageTargets(point, this.decoy.radius))
        c.strike(id, { powerScale: 3 }, this.decoy.skill);
      this.decoy = undefined;
    }
    this.view.plantedTraps = this.view.plantedTraps.filter((trap) => {
      const point = c.groundPointAfter(trap, c.tick() - trap.tick);
      const targets = c.damageTargets(point, trap.radius);
      if (!targets.length) return c.groundAreaActive(point, trap.radius);
      c.recordAreaImpact(trap.skill, point, trap.radius);
      for (const id of targets) c.strike(id, snare.hit, trap.skill);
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
        {
          count: 3,
          intervalTicks: authoredCombatHz,
          effect: { kind: 'healAllies', powerScale: 1 },
        },
        { kind: 'circle', radius: 6 },
      ),
      apply(c: HeroCombat, cast: SkillCast<'field'>) {
        c.placeField(cast.skill, cast.point, cast.radius, {
          count: 3,
          intervalTicks: authoredCombatHz,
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
        state.view.concealedUntil = c.tick() + 2 * authoredCombatHz;
        c.record(cast.skill, c.self, 'ground');
      },
    },
    r: {
      kind: 'field',
      range: snare.range,
      fx: 'custom',
      attack: { kind: 'none', area: { kind: 'circle', radius: snare.radius } },
      apply(c, cast, state) {
        return state.plantTrap(c, cast);
      },
    },
  },
});
