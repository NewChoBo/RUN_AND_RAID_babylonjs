import { skillRank } from '../../combat/skill-amount.ts';
import type { CombatAttackEffect } from '#content/combat/attack-effects.ts';
import type { HeroCombat, HeroEvents, Hit } from '../hero-definition.ts';
import type { CombatTarget, Skill } from '../../combat/combat-state.ts';
import { frozeTuning } from './tuning.ts';

const { passive, e } = frozeTuning;
const { counter } = e;

export class Frostbite implements HeroEvents {
  readonly releaseSounds = { basic: 'ice', q: 'ice', w: 'ice', e: 'ward', r: 'ice' } as const;
  private recharge: number = passive.rechargeTicks;
  readonly chilledUntil = new Map<CombatTarget, number>();
  readonly view = {
    iceCrystals: Number(passive.crystalCapacity),
    guardUntil: 0,
    iceBladesUntil: 0,
    frostbiteUntil: this.chilledUntil,
  };
  onCast(_c: HeroCombat, skill: Skill) {
    this.view.iceCrystals -= passive.crystalCost[skill];
  }
  private rechargeBy(ticks: number) {
    this.recharge -= ticks;
    if (this.recharge <= 0) {
      this.view.iceCrystals = Math.min(passive.crystalCapacity, this.view.iceCrystals + 1);
      this.recharge += passive.rechargeTicks;
    }
  }
  onTimersAdvanced() {
    this.rechargeBy(1);
  }
  onIncomingHit(c: HeroCombat, hit: Hit, damageType: CombatAttackEffect['damage'] | undefined) {
    if (
      this.view.guardUntil <= c.tick() ||
      hit.rule?.piercesShield ||
      // Only magic: an enemy's magic skill or the boss's lightning, not a slam from the field.
      (hit.environmental
        ? hit.school !== 'magic'
        : hit.skill === undefined || damageType !== 'magic')
    )
      return false;
    this.view.guardUntil = 0;
    this.view.iceBladesUntil = c.tick() + counter.durationTicks;
    return true;
  }
  onBeforeHits(c: HeroCombat) {
    const left = this.view.iceBladesUntil - c.tick();
    if (
      !this.view.iceBladesUntil ||
      left < 0 ||
      left >= counter.durationTicks ||
      left % counter.intervalTicks !== 0
    )
      return;
    c.recordAreaImpact(2, c.self, counter.radiusMetres);
    for (const id of c.damageTargets(c.self, counter.radiusMetres))
      c.strike(id, { ...counter.hit, recurring: true, effectStage: 'periodic' }, 2);
  }
  onOutgoingHit(c: HeroCombat, hit: Hit) {
    const chilled = (this.chilledUntil.get(hit.target) ?? 0) > c.tick();
    if (hit.skill === undefined && chilled) this.rechargeBy(passive.basicRechargeBonusTicks);
    if (hit.skill !== undefined && hit.skill !== 1)
      this.chilledUntil.set(hit.target, c.tick() + passive.frostbiteTicks);
    if (chilled && hit.skill === 2 && hit.rule?.effectStage === 'periodic') {
      const rank = skillRank(c.self.rageLoadout, 2);
      return hit.amount + counter.frostbiteBonus[rank - 1]!;
    }
    return hit.amount;
  }
}
