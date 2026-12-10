import { officialAmount, skillAmount, skillRank } from '../../combat/skill-amount.ts';
import { magnusStats } from '#content/combat/hero-stats.ts';
import { magnusUltimateCooldown } from '#content/combat/hero-cooldowns.ts';
import { defineHero, type HeroCombat, type HeroEvents, type Hit } from '../hero-definition.ts';
import { noAttack, type DashPathAttack } from '../../combat/attack-rule.ts';
import { authoredCombatHz, secondsToTicks } from '../../session/tick-time.ts';
import { slow, taunt } from '../../combat/crowd-control.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { pointAlongDirection } from '../../combat/projectiles/projectile-contact.ts';

const attackBoostByRank = [15, 25, 35, 45] as const;
const tauntSecondsByRank = [1, 1.5, 2, 2.5] as const;
// Armor and magic resistance in the shield stance (guide 5743).
const shieldDefensePercent = 5;
const modeBarrier = { hpRatio: 0.05, seconds: 2 } as const;
const shieldCharge = {
  seconds: 2,
  speedScale: 1.3,
  halfWidth: 0.95,
  maxHeightDifference: 0.95,
  repeatSeconds: 0.5,
  hit: {
    ...officialAmount([50, 60, 70, 80], 0.5),
    recurring: true,
    control: [slow(authoredCombatHz, [10, 15, 20, 25])],
  },
  kind: 'dashPath',
} as const satisfies DashPathAttack & { seconds: number; speedScale: number };
const magneticFieldRadius = 2.5;
const pushHit = {
  ...officialAmount([80, 125, 170, 215], 0.4),
  forcedMotion: { kind: CombatEffectKind.Push },
} as const;

class Magnus implements HeroEvents {
  readonly releaseSounds = {
    basic: 'hammer',
    q: 'hammer',
    w: 'spark',
    e: 'ward',
    r: 'ward',
  } as const;
  readonly view = { shieldMode: false, magneticFieldUntil: 0, attackBoostUntil: 0 };
  /** The field's reach, as the cast that raised it had it. */
  magneticRadius: number = magneticFieldRadius;
  attackBoostPercent = 0;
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
    return hit.amount + (opening ? 60 : 0);
  }
  onTimersAdvanced(c: HeroCombat) {
    const remaining = this.view.magneticFieldUntil - c.tick();
    if (remaining >= 0 && remaining % authoredCombatHz === 0) {
      if (this.view.magneticFieldUntil) c.recordAreaImpact(1, c.self, this.magneticRadius);
      for (const id of c.damageTargets(c.self, this.magneticRadius))
        c.strike(id, { ...officialAmount([15, 20, 25, 35], 0, 0.5), effectStage: 'periodic' }, 1);
    }
  }
  passiveStats(c: HeroCombat) {
    // The battle cry raises every hit; the shield stance raises both defenses, gear included.
    const raised = this.view.shieldMode ? shieldDefensePercent : 0;
    return {
      damageDealtPercent: this.view.attackBoostUntil > c.tick() ? this.attackBoostPercent : 0,
      armorPercent: raised,
      magicResistancePercent: raised,
    };
  }
}
export const magnus = defineHero('magnus', {
  stats: magnusStats,
  create: () => new Magnus(),
  skills: [
    {
      kind: 'pulse',
      steeringCast: true,
      fx: 'dashOnly',
      attack: {
        kind: 'none',
        dashContact: shieldCharge,
        area: {
          kind: 'circle',
          radius: (c) => (c.self.heroView.shieldMode ? 0 : 1.5),
        },
      },
      selfDash(c, cast) {
        if (!c.self.heroView.shieldMode) return;
        return {
          point: pointAlongDirection(c.self, cast.direction ?? { dx: 0, dz: 1 }, 1),
          ticks: secondsToTicks(shieldCharge.seconds, c.self.tickRate),
          options: { runSpeedScale: shieldCharge.speedScale, steered: true },
        };
      },
      apply(c, cast) {
        if (cast.selfDash) {
          c.dash(cast.skill, cast.selfDash.point, cast.selfDash.ticks, cast.selfDash.options);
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
          radius: (c) => (c.self.heroView.shieldMode ? 4 : magneticFieldRadius),
        },
      },
      apply(c, cast, state) {
        if (state.view.shieldMode) {
          for (const id of c.damageTargets(cast.point, cast.radius))
            c.strike(
              id,
              {
                powerScale: 0,
                control: [
                  taunt(
                    secondsToTicks(
                      tauntSecondsByRank[skillRank(c.self.rageLoadout, 1) - 1]!,
                      c.tickRate,
                    ),
                    // Since 6/17 the taunted deal only half their damage to Magnus.
                    -50,
                  ),
                ],
              },
              cast.skill,
            );
        } else {
          c.barrier(
            c.self.slot,
            skillAmount(c.self, cast.skill, officialAmount([110, 140, 170, 200], 0, 0.5)),
            5 * authoredCombatHz,
            cast.skill,
          );
          state.view.magneticFieldUntil = c.tick() + 5 * authoredCombatHz;
          state.magneticRadius = cast.radius;
        }
        c.record(cast.skill, c.self);
      },
    },
    {
      kind: 'pulse',
      attack: {
        kind: 'none',
        area: { kind: 'circle', radius: (c) => (c.self.heroView.shieldMode ? 4 : 0) },
      },
      apply(c, cast, state) {
        if (state.view.shieldMode) {
          c.heal(
            c.self.slot,
            40 +
              c.enemies(cast.point, cast.radius).length *
                skillAmount(c.self, cast.skill, officialAmount([50, 70, 90, 110], 0, 0.5)),
            cast.skill,
          );
        } else {
          state.attackBoostPercent = attackBoostByRank[skillRank(c.self.rageLoadout, 2) - 1]!;
          state.view.attackBoostUntil = c.tick() + 5 * authoredCombatHz;
        }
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
        c.barrier(c.self.slot, barrier, modeBarrier.seconds * authoredCombatHz, cast.skill);
        c.record(cast.skill, c.self);
      },
    },
  ],
});
