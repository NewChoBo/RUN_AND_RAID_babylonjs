import { officialAmount, skillAmount } from '../../combat/skill-amount.ts';
import { freesiaStats } from '#content/combat/hero-stats.ts';
import {
  defineHero,
  type CombatDecoy,
  type HeroCombat,
  type HeroEvents,
  type PlantedArea,
} from '../hero-definition.ts';
import { authoredCombatHz, secondsToTicks } from '../../session/tick-time.ts';
import type { DamageTarget } from '../../combat/combat-state.ts';
import type { SkillCast } from '../../combat/skills/skill-rule.ts';
import { blind, confuse, stackingSlow } from '../../combat/crowd-control.ts';
import { defenseBreak } from '../../combat/stat-effects.ts';
import { bolt } from '../../combat/skills/skill-effects.ts';
import { startSkillCooldown } from '../../combat/skills/skill-cooldowns.ts';

const flowerGrace = { magicResistancePerPower: 0.25 } as const;
const hideAndSeekSeconds = 2;
/**
 * The decoy's burst confuses (guide 36547, notice 37323). Neither gives a duration and no footage
 * shows the burst landing, so this is an estimate taken from the one other confusion in the game.
 */
const decoyBurst = {
  ...officialAmount([110, 155, 200, 245], 0, 0.7),
  control: [confuse(1 * authoredCombatHz)],
};
const pollen = {
  radius: 3,
  range: 15,
  intervalSeconds: 1,
  pulses: 3,
  hit: { ...officialAmount([40, 45, 50, 55], 0, 0.5), effectStage: 'periodic' },
  heal: officialAmount([33, 43, 53, 63], 0, 0.3),
} as const;
interface PollenPulse {
  next: number;
  remaining: number;
  healing: boolean;
}
const snare = {
  range: 15,
  radius: 2.5,
  recastSeconds: 3,
  hit: {
    ...officialAmount(225, 0, 0.5),
    control: [stackingSlow({ ticks: 3 * authoredCombatHz, percent: 30 })],
    // Each web that catches someone takes 10 armor and 10 resistance for as long as it slows.
    statEffects: [
      defenseBreak({
        key: 'freesia:web',
        ticks: 3 * authoredCombatHz,
        armor: 10,
        magicResistance: 10,
      }),
    ],
  },
} as const;

class Freesia implements HeroEvents {
  readonly releaseSounds = { basic: 'spark', q: 'spark', w: 'ward', e: 'ward', r: 'void' } as const;
  readonly view = {
    concealedUntil: 0,
    decoy: undefined as CombatDecoy | undefined,
    ultimateRecasts: 0,
    plantedTraps: [] as PlantedArea[],
    poisonedTargets: new Set<DamageTarget>(),
  };
  private readonly pollenPulses = new Map<DamageTarget, PollenPulse>();
  private recastUntil = 0;
  private expireRecast(c: HeroCombat) {
    this.view.ultimateRecasts = 0;
    startSkillCooldown(c.self, 3, c.skillCooldown(3));
  }
  onTimersAdvanced(c: HeroCombat) {
    if (this.view.ultimateRecasts && c.tick() >= this.recastUntil) this.expireRecast(c);
  }
  onKnockout(c: HeroCombat) {
    if (this.view.ultimateRecasts) this.expireRecast(c);
    this.view.decoy = undefined;
    this.view.concealedUntil = 0;
    this.pollenPulses.clear();
    this.view.poisonedTargets.clear();
  }
  spreadPollen(c: HeroCombat, cast: SkillCast<'field'>) {
    const next = c.tick() + secondsToTicks(pollen.intervalSeconds, c.tickRate);
    for (const target of cast.enemies) {
      this.pollenPulses.set(target, { next, remaining: pollen.pulses, healing: false });
      this.view.poisonedTargets.add(target);
    }
    for (const target of c.allies(cast.point, cast.radius))
      this.pollenPulses.set(target, { next, remaining: pollen.pulses, healing: true });
  }
  private advancePollen(c: HeroCombat) {
    const tick = c.tick();
    const interval = secondsToTicks(pollen.intervalSeconds, c.tickRate);
    for (const [target, pulse] of this.pollenPulses) {
      if (pulse.healing ? typeof target !== 'number' || !c.ally(target) : !c.position(target)) {
        this.pollenPulses.delete(target);
        this.view.poisonedTargets.delete(target);
        continue;
      }
      if (tick < pulse.next) continue;
      if (pulse.healing && typeof target === 'number')
        c.heal(target, skillAmount(c.self, 0, pollen.heal), 0);
      else c.strike(target, pollen.hit, 0);
      pulse.next += interval;
      if (!--pulse.remaining) {
        this.pollenPulses.delete(target);
        this.view.poisonedTargets.delete(target);
      }
    }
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
  passiveStats(c: HeroCombat) {
    if (c.self.hero === 'freesia')
      return { magicResistance: c.stats.power * flowerGrace.magicResistancePerPower };
  }
  onBeforeHits(c: HeroCombat) {
    this.advancePollen(c);
    const decoy = this.view.decoy;
    if (decoy && c.tick() >= decoy.until) {
      const point = c.groundPointAfter(decoy, decoy.until - decoy.tick);
      c.recordAreaImpact(decoy.skill, point, decoy.radius);
      for (const id of c.damageTargets(point, decoy.radius)) c.strike(id, decoyBurst, decoy.skill);
      this.view.decoy = undefined;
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
      kind: 'field',
      range: pollen.range,
      attack: {
        kind: 'field',
        area: { kind: 'circle', radius: pollen.radius },
        locksRecipients: true,
      },
      apply(c, cast, state) {
        state.spreadPollen(c, cast);
        c.record(cast.skill, cast.point, 'ground');
      },
    },
    w: {
      ...bolt(
        { ...officialAmount([75, 110, 145, 180], 0, 0.6), control: [blind(75)] },
        { range: 15 },
      ),
      allowAlly: 'includingSelf',
      allyEffect: 'barrier',
      apply(c: HeroCombat, cast: SkillCast<'target'>) {
        if (typeof cast.target === 'number' && c.ally(cast.target)) {
          c.barrier(
            cast.target,
            skillAmount(c.self, cast.skill, officialAmount([95, 140, 185, 230], 0, 0.4)),
            75,
            cast.skill,
          );
          c.guardControl(cast.target, 75);
        }
        c.record(cast.skill, cast.point);
      },
    },
    e: {
      kind: 'pulse',
      attack: { kind: 'none', area: { kind: 'circle', radius: 1.5 } },
      apply(c, cast, state) {
        const tick = c.tick();
        const until = tick + secondsToTicks(hideAndSeekSeconds, c.tickRate);
        state.view.decoy = {
          x: cast.point.x,
          z: cast.point.z,
          skill: cast.skill,
          radius: cast.radius,
          facing: c.facing(),
          hp: c.self.hp,
          tick,
          until,
        };
        state.view.concealedUntil = until;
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
