import { hammerPowers } from './powers.ts';
import { hammerTuning } from './tuning.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { defineHero } from '../hero-definition.ts';
import { spin, sweep } from '../../combat/skills/skill-effects.ts';
import { attackFramesPerSecond, attackTiming } from '#content/combat/attack-timing.ts';
import type { HeroEvents } from '../hero-definition.ts';
import type { AreaAttack } from '../../combat/attack-rule.ts';
import { slow, stun } from '../../combat/crowd-control.ts';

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
  area: { kind: 'circle', radius: e.radiusMetres },
  hit: { powerScale: e.powerScale },
} as const satisfies AreaAttack;
const hammerEvents: HeroEvents = {
  releaseSounds: { basic: 'hammer', q: 'hammer', w: 'hammer', e: 'blade', r: 'blade' },
  passiveStats(combat) {
    const opponents = combat.opponentCount(combat.self, passive.radiusMetres);
    return { armor: opponents * passive.armorPerEnemy };
  },
  resistsControl(runner) {
    return runner.spinTicks > 0;
  },
};
const slam = sweep(
  {
    powerScale: q.powerScale,
    objectiveDamageScale: q.objectiveDamageScale,
    control: [slow(q.slowTicks, q.slowPercent)],
  },
  { kind: 'circle', radius: q.radiusMetres },
  // The hammer comes down on the tenth frame of the swing: that is when it hits.
  attackTiming.hammer.slamContact / attackFramesPerSecond,
);
export const hammer = defineHero('hammer', {
  powers: hammerPowers,
  stats,
  create: () => hammerEvents,
  skills: [
    { ...slam, fx: 'hammerSlam' },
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
    spin(e.durationSeconds * attackFramesPerSecond, whirlwind, { cancelOnRetap: true }),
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
