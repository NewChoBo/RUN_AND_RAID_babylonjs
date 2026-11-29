import { stats, chainSlash, advance, unboundSword } from './tuning.ts';
import { startSkillCooldown } from '../../../../game/combat/skill-cooldowns.ts';
import {
  defineHero,
  type CombatRead,
  type HeroCombat,
  type HeroEvents,
} from '../../../../game/raid/heroes/hero-definition.ts';
import type { RaidRunner, Skill } from '../../../../game/raid/raid-view.ts';
import { RAID_HZ } from '../../../../game/raid/raid-rules.ts';
import {
  raidDirectionFromYaw,
  raidPointAlongDirection,
  raidSteeringYaw,
} from '../../../../game/raid/movement/raid-movement-input.ts';
import { RAID_BASIC_HALF_ANGLE } from '../../../../game/raid/movement/raid-sight.ts';
import {
  RAID_REVERSE_MOVEMENT_VERSION,
  RAID_RILDIN_BACKSTEP_VERSION,
  RAID_STEERING_CAST_VERSION,
} from '../../../../game/raid/raid-version.ts';

import { noAttack, type AreaAttack } from '../../../../game/raid/skills/attack-rule.ts';
import { stun } from '../../../../game/raid/combat/raid-control.ts';

function swordReachBonus(runner: RaidRunner, tick: number) {
  return (runner.heroView.empoweredUntil ?? 0) > tick ? unboundSword.reachBonus : 0;
}

function slashRearward(combat: CombatRead) {
  if (combat.rulesVersion >= RAID_REVERSE_MOVEMENT_VERSION) return combat.self.retreat;
  return combat.rulesVersion >= RAID_STEERING_CAST_VERSION && combat.self.brake >= 0.5;
}

function backstepYaw(combat: CombatRead) {
  if (
    combat.rulesVersion >= RAID_RILDIN_BACKSTEP_VERSION &&
    combat.self.retreat &&
    !combat.self.jumping
  )
    return raidSteeringYaw(combat.self);
}

function slashRearwardYaw(combat: CombatRead) {
  return backstepYaw(combat) ?? (slashRearward(combat) ? Math.PI : undefined);
}

const chainAttack: AreaAttack<'cast'> = {
  kind: 'area',
  on: 'cast',
  area: {
    kind: 'sector',
    halfAngle: RAID_BASIC_HALF_ANGLE,
    rearwardYaw: slashRearwardYaw,
    belowHeight: chainSlash.maxHeight,
    radius: (combat) => chainSlash.reach + swordReachBonus(combat.self, combat.tick()),
  },
  hit: { powerScale: 1 },
};
const counter: AreaAttack<'counter'> = {
  kind: 'area',
  on: 'counter',
  area: { kind: 'circle', radius: (c) => 5 + swordReachBonus(c.self, c.tick()) },
  hit: { powerScale: 1, control: [stun(30)] },
};
class Rildin implements HeroEvents {
  readonly view = {
    slashes: 0,
    empoweredUntil: 0,
    guardUntil: 0,
  };
  slashUntil = 0;
  strides = 0;
  strideUntil = 0;
  onCast(combat: HeroCombat, skill: Skill) {
    if (skill !== 0) combat.self.basic = 0;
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
  onIncomingHit(combat: HeroCombat) {
    if (this.view.guardUntil <= combat.tick()) return false;
    this.view.guardUntil = 0;
    combat.counter(1);
    const rank = combat.self.rageLoadout.counterRank ?? 1;
    return { rageMultiplier: 2 + (rank - 1) * 0.5 };
  }
}
export const rildin = defineHero(
  stats,
  () => new Rildin(),
  [
    {
      kind: 'pulse',
      attack: chainAttack,
      apply(combat, _cast, state) {
        const comboStep = state.view.slashes + 1;
        const yaw = backstepYaw(combat);
        if (yaw !== undefined) {
          const endpoint = raidPointAlongDirection(
            combat.self,
            raidDirectionFromYaw(yaw),
            chainSlash.backstepMetres,
          );
          combat.dash(0, endpoint, chainSlash.backstepTicks, { comboStep });
        } else
          combat.record(0, combat.self, undefined, { comboStep, facing: slashRearwardYaw(combat) });
        if (++state.view.slashes < chainSlash.limit) {
          combat.self.basic = 0;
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
        state.view.guardUntil = combat.tick() + RAID_HZ + 1;
      },
    },
    {
      kind: 'direction',
      range: advance.reach,
      travelTicks: advance.travelTicks,
      steeringSince: RAID_STEERING_CAST_VERSION,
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
  (runner, tick) => stats.reach + swordReachBonus(runner, tick),
);
