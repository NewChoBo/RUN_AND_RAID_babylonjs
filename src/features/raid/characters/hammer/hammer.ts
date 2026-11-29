import { leapImpactRadius, stats, steadfast } from './tuning.ts';
import { RaidEffectKind } from '../../../../game/raid/combat/raid-effect-kind.ts';
import { defineHero } from '../../../../game/raid/heroes/hero-definition.ts';
import { spin, sweep } from '../../../../game/raid/skills/skill-effects.ts';
import { attackTiming } from '../../../../content/raid/balance/attack-timing.ts';
import type { HeroEvents } from '../../../../game/raid/heroes/hero-definition.ts';
import { casterCircle } from '../../../../game/raid/skills/attack-area.ts';
import type { AreaAttack } from '../../../../game/raid/skills/attack-rule.ts';
import { slow, stun } from '../../../../game/raid/combat/raid-control.ts';
const landing = {
  kind: 'area',
  on: 'land',
  area: { kind: 'circle', radius: leapImpactRadius },
  hit: { powerScale: 2, forcedMotion: { kind: RaidEffectKind.KnockUp, ticks: 30 } },
} as const satisfies AreaAttack;
const whirlwind = {
  kind: 'area',
  on: 'spinPulse',
  area: casterCircle,
  hit: { powerScale: 1 },
} as const satisfies AreaAttack;
const hammerEvents: HeroEvents = {
  defenseModifiers(combat) {
    const rivals = combat.enemies(combat.self, steadfast.radius).filter((id) => id !== 'wagon');
    return { armor: rivals.length * steadfast.armorPerEnemy };
  },
  resistsControl(runner) {
    return runner.spinTicks > 0;
  },
};
export const hammer = defineHero(stats, () => hammerEvents, [
  sweep({ powerScale: 3, control: [slow(30, 10)] }),
  {
    kind: 'leap',
    range: 13,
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
  spin(60, whirlwind, { cancelOnRetap: true }),
  {
    kind: 'target',
    range: 10,
    attack: {
      kind: 'homing',
      speed: attackTiming.hammer.throwSpeed,
      windupTicks: attackTiming.hammer.throwRelease,
      hit: { powerScale: 7, control: [stun(45)] },
      splash: { area: { kind: 'circle', radius: 6 }, hit: { powerScale: 3.5 } },
    },
  },
]);
