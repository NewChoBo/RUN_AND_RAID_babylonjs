import { officialAmount, skillRank } from '../../combat/skill-amount.ts';
import {
  stats,
  chainSlash,
  counterRadius,
  advance,
  unboundSword,
  swordplayWindupScale,
} from './tuning.ts';
import { startSkillCooldown } from '../../combat/skills/skill-cooldowns.ts';
import {
  defineHero,
  type CombatRead,
  type HeroCombat,
  type HeroEvents,
  type Hit,
} from '../hero-definition.ts';
import type { CombatAttackEffect } from '#content/combat/attack-effects.ts';
import type { CombatantView, Skill } from '../../combat/combat-state.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';
import {
  directionFromYaw,
  pointAlongDirection,
} from '../../combat/projectiles/projectile-contact.ts';
import { noAttack, type AreaAttack } from '../../combat/attack-rule.ts';
import { stun } from '../../combat/crowd-control.ts';

function swordReachBonus(combatant: CombatantView, tick: number) {
  return (combatant.heroView.empoweredUntil ?? 0) > tick ? unboundSword.reachBonus : 0;
}

/** The angle from `forward` to `yaw`, from -π to π. */
function turnFrom(forward: number, yaw: number) {
  return Math.atan2(Math.sin(yaw - forward), Math.cos(yaw - forward));
}

/** Whether the slash is a retreat: steered more than a right angle away from the front. */
function slashRetreats({ self, forwardYaw }: CombatRead) {
  return Math.abs(turnFrom(forwardYaw(), self.yaw)) > Math.PI / 2;
}

/**
 * The way the slash cuts. Toward the front, or the way it retreats. Undefined for straight ahead
 * on the road (+Z), as the cone has always cut there.
 */
function slashYaw(read: CombatRead) {
  const forward = read.forwardYaw();
  if (slashRetreats(read)) return read.self.jumping ? forward + Math.PI : read.self.yaw;
  return forward === 0 ? undefined : forward;
}

const chainAttack: AreaAttack<'cast'> = {
  kind: 'area',
  on: 'cast',
  area: {
    kind: 'sector',
    halfAngle: Math.PI / 4,
    rearwardYaw: slashYaw,
    belowHeight: chainSlash.maxHeight,
    radius: (combat) => chainSlash.reach + swordReachBonus(combat.self, combat.tick()),
  },
  hit: {
    ...officialAmount([80, 95, 110, 125], 0.7),
    objectiveDamageScale: chainSlash.objectiveDamageScale,
    inheritsBasicHit: true,
  },
};
const counter: AreaAttack<'counter'> = {
  kind: 'area',
  on: 'counter',
  area: { kind: 'circle', radius: (c) => counterRadius + swordReachBonus(c.self, c.tick()) },
  hit: { ...officialAmount([80, 110, 140, 170], 0.8), control: [stun(30)] },
};
class Rildin implements HeroEvents {
  readonly releaseSounds = {
    basic: 'blade',
    q: 'blade',
    w: 'hammer',
    e: 'blade',
    r: 'spark',
  } as const;
  readonly view = {
    slashes: 0,
    empoweredUntil: 0,
    guardUntil: 0,
  };
  slashUntil = 0;
  strides = 0;
  strideUntil = 0;
  private quickBasic = false;
  readyBasic(combat: HeroCombat) {
    combat.self.basic = 0;
    this.quickBasic = true;
  }
  onCast(combat: HeroCombat, skill: Skill) {
    if (skill !== 0) this.readyBasic(combat);
  }
  onBasicAttack() {
    if (!this.quickBasic) return;
    this.quickBasic = false;
    return { windupScale: swordplayWindupScale };
  }
  onTimersAdvanced(combat: HeroCombat) {
    if (this.view.slashes && this.slashUntil <= combat.tick()) {
      this.view.slashes = 0;
      startSkillCooldown(combat.self, 0, combat.skillCooldown(0));
    }
    if (this.strides && this.strideUntil <= combat.tick()) {
      this.strides = 0;
      startSkillCooldown(combat.self, 2, combat.skillCooldown(2));
    }
  }
  onIncomingHit(
    combat: HeroCombat,
    hit: Hit,
    damageType: CombatAttackEffect['damage'] | undefined,
  ) {
    // The counter answers blows, not magic: a magic skill or the boss's lightning goes through.
    const magic = hit.environmental ? hit.school === 'magic' : damageType === 'magic';
    if (this.view.guardUntil <= combat.tick() || magic) return false;
    this.view.guardUntil = 0;
    combat.counter(1);
    const rank = skillRank(combat.self.rageLoadout, 1);
    return { rageMultiplier: 2 + (rank - 1) * 0.5 };
  }
}
export const rildin = defineHero('rildin', {
  stats,
  create: () => new Rildin(),
  basicReach: (combatant, tick) => stats.reach + swordReachBonus(combatant, tick),
  skills: [
    {
      kind: 'pulse',
      attack: chainAttack,
      fx: 'weaponSweep',
      selfDash(combat) {
        if (slashRetreats(combat) && !combat.self.jumping)
          return {
            point: pointAlongDirection(
              combat.self,
              directionFromYaw(combat.self.yaw),
              chainSlash.backstepMetres,
            ),
            ticks: chainSlash.backstepTicks,
          };
      },
      apply(combat, cast, state) {
        const comboStep = state.view.slashes + 1;
        if (cast.selfDash) combat.dash(0, cast.selfDash.point, cast.selfDash.ticks, { comboStep });
        else combat.record(0, combat.self, undefined, { comboStep, facing: slashYaw(combat) });
        if (++state.view.slashes < chainSlash.limit) {
          state.readyBasic(combat);
          if (state.view.slashes === 1) state.slashUntil = combat.tick() + chainSlash.windowTicks;
          return chainSlash.recastTicks;
        }
        state.view.slashes = 0;
      },
    },
    {
      kind: 'pulse',
      attack: counter,
      apply(combat, _cast, state) {
        combat.record(1, combat.self);
        state.view.guardUntil = combat.tick() + authoredCombatHz + 1;
      },
    },
    {
      kind: 'direction',
      range: advance.reach,
      fx: 'dashOnly',
      travelTicks: advance.travelTicks,
      steeringCast: true,
      attack: noAttack,
      apply(combat, _cast, state) {
        if (++state.strides < 2) {
          state.strideUntil = combat.tick() + advance.windowTicks;
          return advance.travelTicks;
        }
        state.strides = 0;
      },
    },
    {
      kind: 'pulse',
      attack: noAttack,
      apply(combat, _cast, state) {
        combat.record(3, combat.self);
        state.view.empoweredUntil = combat.tick() + unboundSword.durationTicks;
        state.view.slashes = combat.self.cooldowns[0] = combat.self.basic = 0;
      },
    },
  ],
});
