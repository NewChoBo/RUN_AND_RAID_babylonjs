import { officialAmount, skillRank } from '../../combat/skill-amount.ts';

import {
  stats,
  crossSlash,
  lungeTicks,
  daggerReleaseTicks,
  daggerSpeed,
  vengeancePerTenth,
} from './tuning.ts';
import { defineHero } from '../hero-definition.ts';

import { projectile } from '../../combat/skills/skill-effects.ts';
import type { HeroCombat, HeroEvents, Hit } from '../hero-definition.ts';
import type { CombatPoint, CombatTarget, Skill } from '../../combat/combat-state.ts';
import { planarDistance as distance } from '../../../shared/math.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';
import { unitDirection } from '../../combat/projectiles/projectile-contact.ts';
import { actionLocked, slow } from '../../combat/crowd-control.ts';
import { noAttack } from '../../combat/attack-rule.ts';
import type { DirectAttack, DashStrike } from '../../combat/attack-rule.ts';
const trackingHit = officialAmount([80, 100, 120, 140], 0.3);
// Attack speed at 1 m from the marked target by E rank; 6/7.5/9/10.5% less per metre (guide 5744).
const markHastePercent = [60, 75, 90, 105] as const;
const lunge = {
  kind: 'direct',
  on: 'dashEnd',
  contactRange: stats.reach,
  hit: officialAmount([70, 85, 100, 115], 0.5),
} as const satisfies DashStrike;
const execution = {
  kind: 'direct',
  on: 'cast',
  hit: { ...officialAmount(380, 0.5, 1), control: [slow(30, 50)] },
} as const satisfies DirectAttack;

export interface TrackingDagger extends CombatPoint {
  target: CombatTarget;
  height: number;
  releaseTick: number;
}

class Swift implements HeroEvents {
  readonly releaseSounds = {
    basic: 'blade',
    q: 'blade',
    w: 'blade',
    e: 'spark',
    r: 'blade',
  } as const;
  readonly view = {
    quarry: null as CombatTarget | null,
    guardUntil: 0,
    trackingDagger: null as TrackingDagger | null,
  };
  private quarryUntil = 0;
  aimDagger(c: HeroCombat, target: CombatTarget) {
    this.view.trackingDagger = {
      x: c.self.x,
      z: c.self.z,
      height: c.height(c.self) + 1.2,
      target,
      releaseTick: c.tick() + daggerReleaseTicks,
    };
  }
  onCast(c: HeroCombat, skill: Skill) {
    if (skill !== 2 && this.view.trackingDagger && c.tick() < this.view.trackingDagger.releaseTick)
      this.view.trackingDagger = null;
  }
  interruptCast(c: HeroCombat) {
    const shot = this.view.trackingDagger;
    if (!shot || c.tick() > shot.releaseTick) return;
    this.view.trackingDagger = null;
    return 2 as const;
  }
  onBeforeHits(c: HeroCombat) {
    const dagger = this.view.trackingDagger;
    if (!dagger) return;
    const point = c.position(dagger.target, dagger);
    if (!point || (c.tick() <= dagger.releaseTick && actionLocked(c.self))) {
      this.view.trackingDagger = null;
      return;
    }
    if (c.tick() <= dagger.releaseTick) {
      dagger.x = c.self.x;
      dagger.z = c.self.z;
      dagger.height = c.height(c.self) + 1.2;
      return;
    }
    const dx = point.x - dagger.x,
      dz = point.z - dagger.z;
    const dy = ('jumping' in point ? c.height(point) + 1 : 1.8) - dagger.height;
    const gap = Math.hypot(dx, dy, dz);
    const step = daggerSpeed / authoredCombatHz;
    if (gap <= step) {
      c.strike(dagger.target, trackingHit, 2, true);
      this.view.trackingDagger = null;
      return;
    }
    const fraction = step / gap;
    dagger.x += dx * fraction;
    dagger.z += dz * fraction;
    dagger.height += dy * fraction;
  }
  // Vengeance: every tenth of health lost adds 4% critical chance (official guide 5744).
  passiveStats(combat: HeroCombat) {
    const { hp } = combat.stats;
    const tenths = Math.floor((10 * (hp - combat.self.hp)) / hp);
    return tenths > 0 ? { criticalChancePercent: vengeancePerTenth * tenths } : undefined;
  }
  onBasicAttack(combat: HeroCombat) {
    const { basicAttack: amount, cooldown } = combat.stats;
    const target = this.view.quarry !== null && combat.position(this.view.quarry);
    // Fastest within a metre of the marked target; each metre further loses a tenth of the peak.
    const peak = markHastePercent[skillRank(combat.self.rageLoadout, 2) - 1]! / 100;
    const haste =
      target && this.quarryUntil > combat.tick()
        ? Math.max(0, peak * (1 - 0.1 * Math.max(0, distance(combat.self, target) - 1)))
        : 0;
    return { amount, cooldown: Math.ceil(cooldown / (1 + haste)) };
  }
  onOutgoingHit(combat: HeroCombat, hit: Hit) {
    if (!combat.self.respawn && hit.skill === 2) {
      this.view.quarry = hit.target;
      this.quarryUntil = combat.tick() + 5 * authoredCombatHz;
    }
    return hit.amount;
  }
  onTickEnd(combat: HeroCombat) {
    if (this.view.trackingDagger && !combat.position(this.view.trackingDagger.target))
      this.view.trackingDagger = null;
    if (
      this.view.quarry !== null &&
      (this.quarryUntil <= combat.tick() || !combat.position(this.view.quarry))
    )
      this.view.quarry = null;
  }
}
export const swift = defineHero('swift', {
  stats,
  create: () => new Swift(),
  skills: [
    projectile(crossSlash, {
      ...officialAmount([110, 140, 170, 200], 0, 1),
      control: [slow([30, 45, 60, 75], [20, 27, 34, 41])],
    }),
    {
      kind: 'target',
      range: 12,
      attack: lunge,
      fx: 'swiftLunge',
      movement: {
        kind: 'dash',
        plan(combat, { point }) {
          const d = unitDirection(point.x - combat.self.x, point.z - combat.self.z);
          const gap = Math.min(distance(combat.self, point), 0.85);
          return {
            point: { x: point.x - (d?.dx ?? 0) * gap, z: point.z - (d?.dz ?? 1) * gap },
            ticks: lungeTicks,
          };
        },
      },
    },
    {
      kind: 'target',
      range: 12,
      attack: noAttack,
      fx: 'trackingDagger',
      apply(c, cast, state) {
        if (c.self.hero === 'swift') state.aimDagger(c, cast.target);
        else c.strike(cast.target, trackingHit, cast.skill, true);
        c.record(cast.skill, cast.point);
      },
    },
    {
      kind: 'target',
      range: 8,
      attack: execution,
      movement: { kind: 'blink', plan: (_combat, { point }) => ({ x: point.x, z: point.z - 1.1 }) },
      apply(combat, _cast, state) {
        state.view.guardUntil = combat.tick() + 8;
        // The finishing blink is fully invulnerable: no skill, attack or hazard takes Swift.
        combat.self.untargetableUntil = state.view.guardUntil;
      },
    },
  ],
});
