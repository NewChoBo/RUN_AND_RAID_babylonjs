import { hammerTuning } from './tuning.ts';
import { RaidEffectKind } from '../../combat/raid-effect-kind.ts';
import { defineHero } from '../../heroes/hero-definition.ts';
import { spin, sweep } from '../../skills/skill-effects.ts';
import { attackTiming } from '#content/raid/balance/attack-timing.ts';
import type { HeroEvents } from '../../heroes/hero-definition.ts';
import { casterCircle } from '../../skills/attack-area.ts';
import type { AreaAttack } from '../../skills/attack-rule.ts';
import { slow, stun } from '../../combat/raid-control.ts';

const { stats, passive, q, w, e, r } = hammerTuning;

const landing = {
  kind: 'area',
  on: 'land',
  area: { kind: 'circle', radius: w.radiusMetres },
  hit: {
    powerScale: w.powerScale,
    forcedMotion: { kind: RaidEffectKind.KnockUp, ticks: w.knockUpTicks },
  },
} as const satisfies AreaAttack;
const whirlwind = {
  kind: 'area',
  on: 'spinPulse',
  area: casterCircle,
  hit: { powerScale: e.powerScale },
} as const satisfies AreaAttack;
const hammerEvents: HeroEvents = {
  defenseModifiers(combat) {
    const rivals = combat.enemies(combat.self, passive.radiusMetres).filter((id) => id !== 'wagon');
    return { armor: rivals.length * passive.armorPerEnemy };
  },
  resistsControl(runner) {
    return runner.spinTicks > 0;
  },
};
export const hammer = defineHero(
  stats,
  () => hammerEvents,
  [
    sweep(
      { powerScale: q.powerScale, control: [slow(q.slowTicks, q.slowPercent)] },
      casterCircle,
      (runner) => (runner.hero === 'hammer' ? attackTiming.hammer.slamContact : 0),
    ),
    {
      kind: 'leap',
      range: w.rangeMetres,
      attack: landing,
      apply(combat, cast) {
        combat.self.leap = {
          skill: cast.skill,
          from: { x: combat.self.x, z: combat.self.z },
          to: { x: cast.point.x, z: cast.point.z },
          elapsed: 0,
        };
      },
    },
    spin(e.durationTicks, whirlwind, { cancelOnRetap: true }),
    {
      kind: 'target',
      range: r.rangeMetres,
      attack: {
        kind: 'homing',
        speed: attackTiming.hammer.throwSpeed,
        windupTicks: attackTiming.hammer.throwRelease,
        hit: { powerScale: r.powerScale, control: [stun(r.stunTicks)] },
        splash: {
          area: { kind: 'circle', radius: r.splashRadiusMetres },
          hit: { powerScale: r.splashPowerScale },
        },
      },
    },
  ],
  { basicContactTicks: attackTiming.hammer.basic },
);
