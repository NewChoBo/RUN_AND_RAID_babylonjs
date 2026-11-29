import { defineHero, type HeroCombat, type HeroEvents, type Hit } from './hero-definition.ts';
import type { RaidAttackEffect } from '../../../content/raid/attack-effects.ts';
import { noAttack } from '../skills/attack-rule.ts';
import { chartStats } from '../../../content/raid/base-stats.ts';
import { originalCooldownSeconds } from '../../../content/raid/skill-cooldowns.ts';
import { RAID_HZ } from '../raid-rules.ts';
import { slow, stun } from '../raid-control.ts';
import { sweep } from '../skills/skill-effects.ts';

// The May 25 patch adds a short delay to basic attacks after Ice Blink. The exact duration is unknown.
const blinkBasicRecoveryTicks = 6;
export const ICE_CRYSTAL_CAPACITY = 5;
// GM skill guide 5742 and balance patch 9789. Damage constants use the source game's scale.
export const iceBlades = {
  duration: 3 * RAID_HZ,
  interval: RAID_HZ / 2,
  radius: 6,
  baseDamage: [19, 26, 33, 40],
  chilledBonus: [4, 5, 6, 7],
} as const;

class Frostbite implements HeroEvents {
  private recharge = 3 * RAID_HZ;
  readonly chilledUntil = new Map<number | 'wagon', number>();
  readonly view = {
    iceCrystals: ICE_CRYSTAL_CAPACITY,
    guardUntil: 0,
    iceBladesUntil: 0,
    frostbiteUntil: this.chilledUntil,
  };
  onCast(_c: HeroCombat, skill: number) {
    if (skill < 3) this.view.iceCrystals -= skill === 1 ? 2 : 1;
  }
  private rechargeBy(ticks: number) {
    this.recharge -= ticks;
    if (this.recharge <= 0) {
      this.view.iceCrystals = Math.min(ICE_CRYSTAL_CAPACITY, this.view.iceCrystals + 1);
      this.recharge += 3 * RAID_HZ;
    }
  }
  onTimersAdvanced() {
    this.rechargeBy(1);
  }
  onIncomingHit(c: HeroCombat, hit: Hit, damageType: RaidAttackEffect['damage'] | undefined) {
    if (
      this.view.guardUntil <= c.tick() ||
      hit.rule?.piercesShield ||
      (!(c.rulesVersion >= 42 && hit.bossLightning) &&
        (hit.skill === undefined || (c.rulesVersion >= 41 && damageType !== 'magic')))
    )
      return false;
    this.view.guardUntil = 0;
    if (c.rulesVersion >= 42) this.view.iceBladesUntil = c.tick() + iceBlades.duration;
    return true;
  }
  onBeforeHits(c: HeroCombat) {
    const left = this.view.iceBladesUntil - c.tick();
    if (
      !this.view.iceBladesUntil ||
      left < 0 ||
      left >= iceBlades.duration ||
      left % iceBlades.interval !== 0
    )
      return;
    for (const id of c.enemies(c.self, iceBlades.radius))
      c.strike(id, { powerScale: 0.2, recurring: true, effectStage: 'periodic' }, 2);
  }
  onOutgoingHit(c: HeroCombat, hit: Hit) {
    const chilled = (this.chilledUntil.get(hit.target) ?? 0) > c.tick();
    if (hit.skill === undefined && chilled) this.rechargeBy(RAID_HZ);
    if (hit.skill !== undefined && hit.skill !== 1)
      this.chilledUntil.set(hit.target, c.tick() + 4 * RAID_HZ);
    if (hit.skill === 2 && hit.rule?.effectStage === 'periodic') {
      const rank = (c.self.rageLoadout.iceShieldRank ?? 1) - 1;
      const flat = iceBlades.baseDamage[rank]! + (chilled ? iceBlades.chilledBonus[rank]! : 0);
      // Convert flat source HP to the remake scale, then add the scaled magic power contribution.
      return Math.round(flat / 3 + hit.amount);
    }
    return chilled ? Math.round(hit.amount * 1.25) : hit.amount;
  }
}
export const froze = defineHero(
  { ...chartStats.froze, power: 10, radius: 6 },
  () => new Frostbite(),
  [
    {
      kind: 'target',
      range: 12,
      // The guide confirms a thrown lance. Its travel speed is a reconstruction.
      attack: { kind: 'homing', speed: 24, hit: { powerScale: 3, control: [slow(30, 6)] } },
      cooldownTicks: 15,
      available: (r) => (r.heroView.iceCrystals ?? 0) >= 1,
    },
    {
      kind: 'target',
      range: 13,
      allowAlly: true,
      attack: noAttack,
      cooldownTicks: 25,
      available: (r) => (r.heroView.iceCrystals ?? 0) >= 2,
      apply(c, cast, state) {
        c.record(cast.skill, cast.point);
        const facing = c.facing(cast.target);
        c.blink({
          x: cast.point.x - 0.85 * Math.sin(facing),
          z: cast.point.z - 0.85 * Math.cos(facing),
        });
        c.self.basic = Math.max(c.self.basic, blinkBasicRecoveryTicks);
        if ((state.chilledUntil.get(cast.target) ?? 0) > c.tick())
          c.strike(cast.target, { powerScale: 4, control: [slow(RAID_HZ, 15)] }, cast.skill, true);
      },
    },
    {
      kind: 'pulse',
      attack: noAttack,
      available: (r) => (r.heroView.iceCrystals ?? 0) >= 1,
      apply(c, cast, state) {
        state.view.guardUntil = c.tick() + 2 * RAID_HZ;
        c.record(cast.skill, c.self);
        if (c.rulesVersion >= 42)
          return (
            originalCooldownSeconds('froze', 2, c.self.rageLoadout.iceShieldRank ?? 1)! * RAID_HZ
          );
      },
    },
    // Fifteen ticks stunned, then sixty ticks of slowed movement.
    sweep({ powerScale: 3, control: [stun(15), slow(60, 40, 15)] }, { kind: 'circle', radius: 12 }),
  ],
);
