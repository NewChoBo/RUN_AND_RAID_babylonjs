import { kaikenPowers } from './powers.ts';
import {
  stats,
  crescent,
  risingMoon,
  fullMoon,
  moonDance,
  moonPassive,
  swordWaveHit,
} from './tuning.ts';
import { defineHero } from '../hero-definition.ts';
import {
  directionFromYaw,
  pointAlongDirection,
} from '../../combat/projectiles/projectile-contact.ts';

import { projectile, spin } from '../../combat/skills/skill-effects.ts';
import type { HeroCombat, HeroEvents, Hit } from '../hero-definition.ts';
import type { CombatPoint } from '../../combat/combat-state.ts';
import type { AreaAttack } from '../../combat/attack-rule.ts';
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
  readonly releaseSounds = {
    basic: 'blade',
    q: 'blade',
    w: 'spark',
    e: 'blade',
    r: 'blade',
  } as const;
  readonly view = { rootedTicks: 0, rootDuration: fullMoon.spinTicks };
  private lastMoonHit = 0;
  resistsControl(combatant: HeroCombat['self']) {
    return combatant.spinTicks > 0;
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
  onDashEnd(combat: HeroCombat, center: CombatPoint) {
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
export const kaiken = defineHero('kaiken', {
  powers: kaikenPowers,
  stats,
  create: () => new Kaiken(),
  skills: [
    projectile(crescent, swordWaveHit),
    projectile(risingMoon, swordWaveHit),
    {
      kind: 'pulse',
      range: fullMoon.range,
      fx: 'fullMoon',
      steeringCast: true,
      recastDuringDash: true,
      attack: fullMoonHit,
      selfDash(combat, cast) {
        if (combat.self.dash) return;
        const direction = cast.direction ?? directionFromYaw(combat.facing());
        return {
          point: pointAlongDirection(combat.self, direction, fullMoon.range),
          ticks: fullMoon.dashTicks,
        };
      },
      apply(combat, cast) {
        if (cast.selfDash) combat.dash(cast.skill, cast.selfDash.point, cast.selfDash.ticks);
        else combat.finishDash();
      },
    },
    spin(moonDance.ticks, moonDanceHit, { locksJump: true }),
  ],
});
