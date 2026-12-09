import { officialAmount, skillAmount } from '../../combat/skill-amount.ts';
import { fromLegacyHealth } from '../../combat/health-units.ts';
import { orbDurationSeconds, stats } from './tuning.ts';
import { silence, slow } from '../../combat/crowd-control.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { defineHero, type HeroCombat, type HeroEvents, type HeroView } from '../hero-definition.ts';

const orbArea = { kind: 'circle', radius: 7 } as const;

class Alice implements HeroEvents {
  readonly releaseSounds = { basic: 'ward', q: 'spark', w: 'ward', e: 'spark', r: 'ward' } as const;
  /** The orb's ticks left and its reach, as the cast that raised it had it. */
  readonly orb = { remaining: 0, radius: orbArea.radius as number };
  readonly view: HeroView;
  constructor() {
    const orb = this.orb;
    this.view = {
      get orbTicks() {
        return orb.remaining;
      },
    };
  }
  resistsControl() {
    return this.orb.remaining > 0;
  }
  onTimersAdvanced(combat: HeroCombat) {
    if (this.orb.remaining && --this.orb.remaining % combat.tickRate === 0) {
      const { radius } = this.orb;
      combat.recordAreaImpact(3, combat.self, radius);
      for (const enemy of combat.damageTargets(combat.self, radius))
        combat.strike(enemy, { ...officialAmount(75, 0, 0.3), recurring: true }, 3);
      for (const ally of combat.allies(combat.self, radius))
        combat.heal(ally, skillAmount(combat.self, 3, officialAmount(85, 0, 0.3)), 3);
    }
    if (combat.tick() % (12 * combat.tickRate) === 0) {
      for (const ally of combat.allies(combat.self, 5)) {
        if (ally !== combat.self.slot) combat.heal(ally, fromLegacyHealth(1));
      }
    }
  }
}
export const alice = defineHero('alice', {
  basicDelivery: { kind: 'homing', speed: 36 },
  stats,
  create: () => new Alice(),
  skills: [
    {
      kind: 'pulse',
      attack: {
        kind: 'area',
        on: 'cast',
        area: { kind: 'circle', radius: 3, belowHeight: 0.65 },
        hit: {
          ...officialAmount([105, 135, 165, 195], 0, 0.6),
          forcedMotion: { kind: CombatEffectKind.Push },
        },
      },
      apply(combat, cast) {
        combat.record(cast.skill, combat.self, 'ground');
      },
    },
    {
      kind: 'target',
      allowAlly: 'includingSelf',
      allyEffect: 'heal',
      range: 15,
      attack: {
        kind: 'direct',
        on: 'cast',
        hit: {
          ...officialAmount([85, 125, 165, 205], 0, 0.3),
          control: [silence([15, 30, 45, 60])],
        },
      },
      apply(combat, cast) {
        if (typeof cast.target === 'number' && !combat.position(cast.target)) {
          combat.heal(
            cast.target,
            skillAmount(combat.self, cast.skill, officialAmount([110, 140, 170, 200], 0, 0.8)),
            cast.skill,
          );
          combat.self.lastWard = cast.target;
        }
        combat.record(cast.skill, cast.point);
      },
    },
    {
      kind: 'target',
      allowAlly: 'includingSelf',
      allyEffect: 'barrier',
      range: 15,
      attack: {
        kind: 'direct',
        on: 'cast',
        hit: {
          ...officialAmount([90, 120, 150, 180], 0, 0.7),
          control: [slow(60, [20, 26, 32, 38])],
        },
      },
      apply(combat, cast) {
        if (typeof cast.target === 'number' && !combat.position(cast.target)) {
          combat.barrier(
            cast.target,
            skillAmount(combat.self, cast.skill, officialAmount([110, 140, 170, 200], 0, 0.8)),
            75,
            cast.skill,
          );
          combat.self.lastWard = cast.target;
        }
        combat.record(cast.skill, cast.point);
      },
    },
    {
      kind: 'pulse',
      attack: { kind: 'none', area: orbArea },
      apply(combat, cast, state) {
        state.orb.remaining = orbDurationSeconds * combat.tickRate;
        state.orb.radius = cast.radius;
        combat.self.jumpLock = state.orb;
        combat.record(cast.skill, combat.self, 'ground');
      },
    },
  ],
});
