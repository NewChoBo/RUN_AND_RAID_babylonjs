import {
  stats,
  crescent,
  risingMoon,
  fullMoon,
  moonDance,
  moonPassive,
  swordWaveHit,
} from './tuning.ts';
import { defineHero } from '../../../../game/raid/heroes/hero-definition.ts';
import { raidSteeringYaw } from '../../../../game/raid/movement/raid-facing.ts';
import { RAID_STEERING_CAST_VERSION } from '../../../../game/raid/raid-version.ts';

import { projectile, spin } from '../../../../game/raid/skills/skill-effects.ts';
import type { HeroCombat, HeroEvents, Hit } from '../../../../game/raid/heroes/hero-definition.ts';
import type { AreaAttack } from '../../../../game/raid/skills/attack-rule.ts';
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
  onDashEnd(combat: HeroCombat) {
    this.view.rootedTicks = fullMoon.spinTicks;
    combat.record(2, combat.self, 'spin');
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
export const kaiken = defineHero(stats, () => new Kaiken(), [
  projectile(crescent, swordWaveHit),
  projectile(risingMoon, swordWaveHit),
  {
    kind: 'pulse',
    range: fullMoon.range,
    travelFrame: 'wagon',
    recastDuringDash: true,
    attack: fullMoonHit,
    apply(combat) {
      if (combat.self.dash) {
        combat.finishDash();
        return;
      }
      const yaw =
        combat.rulesVersion >= RAID_STEERING_CAST_VERSION
          ? raidSteeringYaw(combat.self)
          : combat.facing();
      combat.dash(
        2,
        {
          x: combat.self.x + Math.sin(yaw) * fullMoon.range,
          z: combat.self.z + Math.cos(yaw) * fullMoon.range,
        },
        fullMoon.dashTicks,
      );
    },
  },
  spin(moonDance.ticks, moonDanceHit),
]);
