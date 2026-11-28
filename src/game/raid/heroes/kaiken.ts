import { stats, crescent, risingMoon, fullMoonDash } from '../../../content/raid/heroes/kaiken.ts';
import { defineHero } from './hero-definition.ts';

import { projectile, spin } from '../skills/skill-effects.ts';
import type { HeroCombat, HeroEvents, Hit } from './hero-definition.ts';
import type { AreaAttack } from '../skills/attack-rule.ts';
const fullMoon = {
  kind: 'area',
  on: 'dashEnd',
  area: { kind: 'circle', radius: 5 },
  hit: { powerScale: 2 },
} as const satisfies AreaAttack;
const moonDance = {
  kind: 'area',
  on: 'spinPulse',
  area: { kind: 'circle', radius: 8 },
  hit: { powerScale: 2 },
} as const satisfies AreaAttack;
export const FULL_MOON_SPIN_TICKS = 16;
class Kaiken implements HeroEvents {
  readonly view = { rootedTicks: 0, rootDuration: FULL_MOON_SPIN_TICKS };
  private lastMoonHit = 0;
  resistsControl(runner: HeroCombat['self']) {
    return runner.spinTicks > 0;
  }
  onOutgoingHit(combat: HeroCombat, hit: Hit) {
    if (combat.self.respawn) return hit.amount;
    const bonus = Math.min(5, Math.floor((combat.tick() - this.lastMoonHit) / 60)) * 2;
    this.lastMoonHit = combat.tick();
    return hit.amount + bonus;
  }
  onDashEnd(combat: HeroCombat) {
    this.view.rootedTicks = FULL_MOON_SPIN_TICKS;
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
  projectile(crescent, { powerScale: 2 }),
  projectile(risingMoon, { powerScale: 2 }),
  {
    kind: 'pulse',
    range: fullMoonDash.range,
    travelFrame: 'wagon',
    recastDuringDash: true,
    attack: fullMoon,
    apply(combat) {
      if (combat.self.dash) {
        combat.finishDash();
        return;
      }
      const yaw = combat.facing();
      combat.dash(
        2,
        {
          x: combat.self.x + Math.sin(yaw) * fullMoonDash.range,
          z: combat.self.z + Math.cos(yaw) * fullMoonDash.range,
        },
        fullMoonDash.ticks,
      );
    },
  },
  spin(75, moonDance),
]);
