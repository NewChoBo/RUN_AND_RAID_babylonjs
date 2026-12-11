import { fromLegacyHealth } from '../../combat/health-units.ts';
import { officialAmount } from '../../combat/skill-amount.ts';
import { defineHero, type HeroCombat, type HeroEvents, type Hit } from '../hero-definition.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import type { Combatant, Skill } from '../../combat/combat-state.ts';
import type { SkillCast } from '../../combat/skills/skill-rule.ts';
import { shot } from '../archive-skills.ts';
import type { DashPathAttack, HomingAttack } from '../../combat/attack-rule.ts';
import { authoredCombatHz, secondsToTicks } from '../../session/tick-time.ts';
import { startSkillCooldown } from '../../combat/skills/skill-cooldowns.ts';
import { confuse } from '../../combat/crowd-control.ts';

// Damage follows the GM skill table (guide 22713). PD and MD are the equipment bonuses.
const escapeDurationSeconds = 2;
/**
 * Footage (1:52.25-1:53.3) climbs to the top in about 0.4 s and hangs there. The landing is a
 * slam: the user's play memory has it come down faster than the footage's rough 0.3 s, so it
 * drops in 0.15 s. A recast starts that drop instead of snapping to the ground.
 */
const escapeRiseSeconds = 0.4;
const escapeFallSeconds = 0.15;
/** The guide gives one second. Footage shows the mark over a struck enemy for as long. */
const escapeConfusionSeconds = 1;
const scattershot = {
  reach: 6,
  recoilMetres: 2,
  recoilSeconds: 0.2,
  hit: officialAmount([150, 180, 210, 240], 0.3, 0.5),
} as const;
const sniper = {
  reach: 20,
  pierceScale: 0.5,
  damage: { ...officialAmount(240, 0.5), piercesShield: true },
  recastSeconds: 3,
  bleed: { secondsBetweenHits: 1, pulses: 2, hit: officialAmount(40, 0, 1) },
} as const;

function basicInterval(base: number, stacks: number) {
  return Math.ceil(base / (1 + 0.3 * stacks));
}

class Vallet implements HeroEvents {
  readonly releaseSounds = { basic: 'shot', q: 'shot', w: 'blade', e: 'shot', r: 'shot' } as const;
  readonly view = {
    escapeTicks: 0,
    escapeDurationTicks: 0,
    escapeRiseTicks: 0,
    escapeFallTicks: 0,
    firingStacks: 0,
    ultimateRecasts: 0,
  };
  private readonly bleeding = new Map<number, { tick: number; remaining: number }>();
  private firingUntil = 0;
  private recastUntil = 0;
  private isFollowup = false;
  private setStacks(c: HeroCombat, stacks: number) {
    if (stacks === this.view.firingStacks) return;
    const previous = basicInterval(c.stats.cooldown, this.view.firingStacks);
    const next = basicInterval(c.stats.cooldown, stacks);
    // Preserve the completed portion of the current basic attack's recovery.
    c.self.basic = Math.ceil((c.self.basic * next) / previous);
    this.view.firingStacks = stacks;
  }
  onCast(c: HeroCombat, skill: Skill) {
    if (skill === 3) {
      this.isFollowup = this.view.ultimateRecasts > 0;
      this.view.ultimateRecasts = 0;
    }
    this.setStacks(c, Math.min(3, this.view.firingStacks + 1));
    this.firingUntil = c.tick() + 3 * authoredCombatHz;
  }
  onProjectileRelease(c: HeroCombat, skill: Skill) {
    if (skill !== 3 || this.isFollowup) return;
    this.view.ultimateRecasts = 1;
    this.recastUntil = c.tick() + secondsToTicks(sniper.recastSeconds, c.tickRate);
    startSkillCooldown(c.self, 3, 0);
  }
  onDamageDealt(c: HeroCombat, hit: Hit, victim: Combatant, damage: number) {
    if (
      hit.skill !== 3 ||
      hit.rule?.effectStage === 'periodic' ||
      damage <= 0 ||
      c.self.respawn ||
      victim.team === c.self.team
    )
      return;
    this.bleeding.set(victim.slot, {
      tick: c.tick() + secondsToTicks(sniper.bleed.secondsBetweenHits, c.tickRate),
      remaining: sniper.bleed.pulses,
    });
  }
  onBasicAttack(c: HeroCombat) {
    return {
      amount: c.stats.basicAttack,
      cooldown: basicInterval(c.stats.cooldown, this.view.firingStacks),
    };
  }
  onTimersAdvanced(c: HeroCombat) {
    if (this.view.firingStacks && c.tick() >= this.firingUntil) this.setStacks(c, 0);
    if (this.view.ultimateRecasts && c.tick() >= this.recastUntil) this.expireRecast(c);
    for (const [target, bleed] of this.bleeding) {
      if (!c.position(target)) this.bleeding.delete(target);
      else if (c.tick() >= bleed.tick) {
        c.strike(target, { ...sniper.bleed.hit, effectStage: 'periodic' }, 3);
        bleed.tick += secondsToTicks(sniper.bleed.secondsBetweenHits, c.tickRate);
        if (!--bleed.remaining) this.bleeding.delete(target);
      }
    }
  }
  private expireRecast(c: HeroCombat) {
    this.view.ultimateRecasts = 0;
    startSkillCooldown(c.self, 3, c.skillCooldown(3));
  }
  onKnockout(c: HeroCombat) {
    this.setStacks(c, 0);
    this.firingUntil = this.view.escapeTicks = 0;
    if (this.view.ultimateRecasts) this.expireRecast(c);
    this.bleeding.clear();
  }
  interruptCast(c: HeroCombat) {
    if (!this.view.escapeTicks) return;
    if (!c.self.launchDuration) c.fallFromSkill();
    this.view.escapeTicks = 0;
    return 2 as const;
  }
  /** Cut the hover short. The landing still follows the fall. */
  descend(c: HeroCombat) {
    const skipped = this.view.escapeTicks - this.view.escapeFallTicks;
    if (skipped <= 0) return;
    this.view.escapeTicks -= skipped;
    this.view.escapeDurationTicks -= skipped;
    if (!c.self.launchDuration) c.self.jumping = this.view.escapeTicks;
  }
  land(c: HeroCombat) {
    this.view.escapeTicks = 0;
    if (!c.self.launchDuration) c.self.jumping = 0;
    c.recordLanding(2);
  }
  onBeforeHits(c: HeroCombat) {
    if (this.view.escapeTicks && --this.view.escapeTicks === 0) this.land(c);
  }
}
const scatter = shot(scattershot.hit, [-0.28, 0, 0.28], false, scattershot.reach);
const scatterRecoil: DashPathAttack = {
  kind: 'dashPath',
  halfWidth: 0.8,
  maxHeightDifference: 0.8,
  hit: scattershot.hit,
};
const snipe = shot(sniper.damage, [0], true, sniper.reach);
const explosiveRound: HomingAttack = {
  kind: 'homing',
  // In the original the cast gauge fills for 0.36 s before the muzzle flash.
  windupSeconds: 0.36,
  speed: 24,
  hit: { ...officialAmount([105, 115, 125, 135], 0.3), inheritsBasicHit: true },
};
export const vallet = defineHero('vallet', {
  basicDelivery: { kind: 'homing', speed: 90 },
  stats: { ...chartStats.vallet, power: 0, effectPower: fromLegacyHealth(10), radius: 3.8 },
  create: () => new Vallet(),
  skills: [
    {
      kind: 'target',
      range: 10,
      fx: 'custom',
      attack: explosiveRound,
    },
    {
      ...scatter,
      attack: { ...scatter.attack, dashContact: scatterRecoil },
      selfDash(c, cast) {
        if (!cast.direction) return;
        const ticks = secondsToTicks(scattershot.recoilSeconds, c.self.tickRate);
        return {
          ticks,
          point: c.groundPointAfter(
            {
              x: c.self.x - scattershot.recoilMetres * cast.direction.dx,
              z: c.self.z - scattershot.recoilMetres * cast.direction.dz,
            },
            -ticks,
          ),
        };
      },
      apply(c: HeroCombat, cast: SkillCast<'direction'>) {
        if (cast.selfDash) c.dash(cast.skill, cast.selfDash.point, cast.selfDash.ticks);
      },
    },
    {
      kind: 'pulse',
      allowsAirCast: (combatant) => !!combatant.heroView.escapeTicks,
      attack: {
        kind: 'area',
        on: 'land',
        area: { kind: 'circle', radius: 2 },
        hit: {
          ...officialAmount([140, 160, 180, 200], 0, 1.5),
          control: [confuse(escapeConfusionSeconds * authoredCombatHz)],
        },
      },
      apply(c, cast, state) {
        if (state.view.escapeTicks) {
          state.descend(c);
          return;
        }
        const duration = secondsToTicks(escapeDurationSeconds, c.tickRate);
        state.view.escapeRiseTicks = secondsToTicks(escapeRiseSeconds, c.tickRate);
        state.view.escapeFallTicks = secondsToTicks(escapeFallSeconds, c.tickRate);
        state.view.escapeDurationTicks = state.view.escapeTicks = c.self.jumping = duration;
        c.record(cast.skill, c.self, undefined, { motionImpact: 'pending' });
      },
    },
    {
      ...snipe,
      // Snipe has no aim: both shots go straight along Vallet's front, which in the wagon chase
      // is up the road. The second must be fired within its window after the first.
      steeringCast: 'forward',
      attack: {
        ...snipe.attack,
        flight: { ...snipe.attack.flight, pierceScale: sniper.pierceScale },
      },
    },
  ],
});
