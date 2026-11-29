import {
  stats,
  crescent,
  risingMoon,
  fullMoon,
  moonDance,
  moonPassive,
  swordWaveHit,
} from './tuning.ts';
import { defineHero } from '../../heroes/hero-definition.ts';
import { attackTiming } from '#content/raid/balance/attack-timing.ts';
import {
  raidDirectionFromYaw,
  raidPointAlongDirection,
} from '../../movement/raid-movement-input.ts';

import { projectile, spin } from '../../skills/skill-effects.ts';
import type { HeroCombat, HeroEvents, Hit } from '../../heroes/hero-definition.ts';
import type { RaidPoint } from '../../raid-view.ts';
import type { AreaAttack } from '../../skills/attack-rule.ts';
const fullMoonHit = {
  kind: 'area',
  on: 'dashEnd',
  area: { kind: 'circle', radius: fullMoon.radius },
  hit: { powerScale: fullMoon.powerScale },
} as const satisfies AreaAttack;
const moonDanceHit = {
  kind: 'area',
  on: 'spinPulse',
  area: { kind: 'circle', radius: moonDance.radius },
  hit: { powerScale: moonDance.powerScale },
} as const satisfies AreaAttack;
class Kaiken implements HeroEvents {
  readonly view = { rootedTicks: 0, rootDuration: fullMoon.spinTicks };
  private lastMoonHit = 0;
  resistsControl(runner: HeroCombat['self']) {
    return runner.spinTicks > 0;
  }
  onOutgoingHit(combat: HeroCombat, hit: Hit) {
    if (combat.self.respawn) return hit.amount;
    const bonus =
      Math.min(
        moonPassive.maxStacks,
        Math.floor((combat.tick() - this.lastMoonHit) / moonPassive.ticksPerStack),
      ) * moonPassive.damagePerStack;
    this.lastMoonHit = combat.tick();
    return hit.amount + bonus;
  }
  onDashEnd(combat: HeroCombat, center: RaidPoint) {
    this.view.rootedTicks = fullMoon.spinTicks;
    combat.record(2, center, 'spin');
  }
  onTimersAdvanced() {
    if (this.view.rootedTicks) this.view.rootedTicks--;
  }
  interruptCast() {
    if (!this.view.rootedTicks) return;
    this.view.rootedTicks = 0;
    return 2 as const;
  }
  onRespawn(combat: HeroCombat) {
    this.lastMoonHit = combat.tick();
  }
}
export const kaiken = defineHero(
  stats,
  () => new Kaiken(),
  [
    projectile(crescent, swordWaveHit),
    projectile(risingMoon, swordWaveHit),
    {
      kind: 'pulse',
      range: fullMoon.range,
      steeringCast: true,
      travelFrame: 'wagon',
      recastDuringDash: true,
      attack: fullMoonHit,
      apply(combat, cast) {
        if (combat.self.dash) {
          combat.finishDash();
          return;
        }
        const direction = cast.direction ?? raidDirectionFromYaw(combat.facing());
        combat.dash(
          cast.skill,
          raidPointAlongDirection(combat.self, direction, fullMoon.range),
          fullMoon.dashTicks,
        );
      },
    },
    spin(moonDance.ticks, moonDanceHit),
  ],
  { basicContactTicks: attackTiming.kaiken.basic, jump: { blocked: (runner) => !!runner.spin } },
);
