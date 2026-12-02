import { hammerTuning } from './tuning.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { defineHero } from '../hero-definition.ts';
import { spin, sweep } from '../../combat/skill-effects.ts';
import { attackFramesPerSecond, attackTiming } from '#content/raid/balance/attack-timing.ts';
import type { HeroEvents } from '../hero-definition.ts';
import { casterCircle } from '../../combat/attack-area.ts';
import type { AreaAttack } from '../../combat/attack-rule.ts';
import { slow, stun } from '../../raid/combat/raid-control.ts';

const { stats, passive, q, w, e, r } = hammerTuning;

const landing = {
  kind: 'area',
  on: 'land',
  area: { kind: 'circle', radius: w.radiusMetres },
  hit: {
    powerScale: w.powerScale,
    forcedMotion: { kind: CombatEffectKind.KnockUp, ticks: w.knockUpTicks },
  },
} as const satisfies AreaAttack;
const whirlwind = {
  kind: 'area',
  on: 'spinPulse',
  area: casterCircle,
  hit: { powerScale: e.powerScale },
} as const satisfies AreaAttack;
const hammerEvents: HeroEvents = {
  releaseSounds: { basic: 'hammer', q: 'hammer', w: 'hammer', e: 'blade', r: 'blade' },
  defenseModifiers(combat) {
    const opponents = combat.opponentCount(combat.self, passive.radiusMetres);
    return { armor: opponents * passive.armorPerEnemy };
  },
  resistsControl(runner) {
    return runner.spinTicks > 0;
  },
};
export const hammer = defineHero('hammer', {
  stats,
  create: () => hammerEvents,
  skills: [
    {
      ...sweep({ powerScale: q.powerScale, control: [slow(q.slowTicks, q.slowPercent)] }),
      fx: 'hammerSlam',
    },
    {
      kind: 'leap',
      fx: 'hammerLeap',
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
      fx: 'hammerThrow',
      range: r.rangeMetres,
      attack: {
        kind: 'homing',
        speed: attackTiming.hammer.throwSpeed,
        windupSeconds: attackTiming.hammer.throwRelease / attackFramesPerSecond,
        hit: { powerScale: r.powerScale, control: [stun(r.stunTicks)] },
        splash: {
          area: { kind: 'circle', radius: r.splashRadiusMetres },
          hit: { powerScale: r.splashPowerScale },
        },
      },
    },
  ],
});
