import { magnusStats } from '#content/raid/balance/base-stats.ts';
import { magnusUltimateCooldown } from '#content/raid/balance/skill-cooldowns.ts';
import { defineHero, type HeroCombat, type HeroEvents, type Hit } from '../hero-definition.ts';
import { noAttack } from '../../combat/attack-rule.ts';
import { RAID_HZ } from '../../raid/raid-rules.ts';
import { taunt } from '../../raid/combat/raid-control.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { raidPointAlongDirection } from '../../raid/movement/raid-movement-input.ts';
import type { RaidPoint } from '../../raid/raid-view.ts';

const modeBarrier = { hpRatio: 0.05, seconds: 2 } as const;
const shieldChargeRadius = 4;
const magneticFieldRadius = 5;
const pushHit = { powerScale: 3, forcedMotion: { kind: CombatEffectKind.Push } } as const;

class Magnus implements HeroEvents {
  readonly releaseSounds = {
    basic: 'hammer',
    q: 'hammer',
    w: 'spark',
    e: 'ward',
    r: 'ward',
  } as const;
  readonly view = { shieldMode: false, magneticFieldUntil: 0, attackBoostUntil: 0 };
  private readonly inactiveReadyAt = [0, 0, 0];
  changeMode(c: HeroCombat) {
    const now = c.tick();
    for (const slot of [0, 1, 2] as const) {
      const previous = c.self.cooldowns[slot]!;
      c.self.cooldowns[slot] = Math.max(0, this.inactiveReadyAt[slot]! - now);
      this.inactiveReadyAt[slot] = now + previous;
    }
    this.view.shieldMode = !this.view.shieldMode;
  }
  onKnockout(c: HeroCombat) {
    if (this.view.shieldMode) this.changeMode(c);
    this.view.magneticFieldUntil = this.view.attackBoostUntil = 0;
    this.openingStrike = false;
  }
  resistsControl(r: HeroCombat['self']) {
    return this.view.shieldMode && r.dash?.skill === 0;
  }
  openingStrike = false;
  onOutgoingHit(c: HeroCombat, hit: Hit) {
    const opening = this.openingStrike && hit.skill === undefined;
    if (opening) this.openingStrike = false;
    return (
      Math.round(hit.amount * (this.view.attackBoostUntil > c.tick() ? 1.3 : 1)) +
      (opening ? 10 : 0)
    );
  }
  onTimersAdvanced(c: HeroCombat) {
    const remaining = this.view.magneticFieldUntil - c.tick();
    if (remaining >= 0 && remaining % RAID_HZ === 0) {
      for (const id of c.damageTargets(c.self, magneticFieldRadius))
        c.strike(id, { powerScale: 1, effectStage: 'periodic' }, 1);
    }
  }
  onIncomingDamage(amount: number) {
    return this.view.shieldMode ? Math.round(amount * 0.8) : amount;
  }
  onDashEnd(c: HeroCombat, center: RaidPoint) {
    for (const id of c.damageTargets(center, shieldChargeRadius)) c.strike(id, pushHit, 0);
  }
}
export const magnus = defineHero('magnus', {
  stats: magnusStats,
  create: () => new Magnus(),
  skills: [
    {
      kind: 'pulse',
      steeringCast: true,
      dashImpact: true,
      attack: {
        kind: 'none',
        area: {
          kind: 'circle',
          radius: (c) => (c.self.heroView.shieldMode ? shieldChargeRadius : 3),
        },
      },
      apply(c, cast, state) {
        if (state.view.shieldMode) {
          const direction = cast.direction ?? { dx: 0, dz: 1 };
          c.dash(cast.skill, raidPointAlongDirection(c.self, direction, 5), 8);
          return;
        }
        for (const id of c.damageTargets(cast.point, cast.radius))
          c.strike(id, pushHit, cast.skill);
        c.record(cast.skill, c.self, 'ground');
      },
    },
    {
      kind: 'pulse',
      attack: {
        kind: 'none',
        area: {
          kind: 'circle',
          radius: (c) => (c.self.heroView.shieldMode ? 8 : magneticFieldRadius),
        },
      },
      apply(c, cast, state) {
        if (state.view.shieldMode) {
          for (const id of c.damageTargets(cast.point, cast.radius))
            c.strike(id, { powerScale: 2, control: [taunt(RAID_HZ)] }, cast.skill);
        } else {
          c.barrier(c.self.slot, 24, 5 * RAID_HZ);
          state.view.magneticFieldUntil = c.tick() + 5 * RAID_HZ;
        }
        c.record(cast.skill, c.self);
      },
    },
    {
      kind: 'pulse',
      attack: {
        kind: 'none',
        area: { kind: 'circle', radius: (c) => (c.self.heroView.shieldMode ? 8 : 0) },
      },
      apply(c, cast, state) {
        if (state.view.shieldMode)
          c.heal(c.self.slot, 12 + 8 * c.opponentCount(cast.point, cast.radius));
        else state.view.attackBoostUntil = c.tick() + 5 * RAID_HZ;
        c.record(cast.skill, c.self);
      },
    },
    {
      kind: 'pulse',
      attack: noAttack,
      noRageCost: true,
      cooldownTicks: magnusUltimateCooldown,
      apply(c, cast, state) {
        state.changeMode(c);
        state.openingStrike = !state.view.shieldMode;
        const barrier = Math.round(c.stats.hp * modeBarrier.hpRatio);
        c.barrier(c.self.slot, barrier, modeBarrier.seconds * RAID_HZ);
        c.record(cast.skill, c.self);
      },
    },
  ],
});
