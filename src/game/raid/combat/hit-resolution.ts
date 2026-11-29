import { raidRageGain } from '../../../content/raid/balance/rage.ts';
import { RAID_IMPACT_FEEDBACK } from '../../../content/raid/battle/impact-feedback.ts';
import { raidChampionDamage, raidDamageSchool } from '../../../content/raid/balance/defenses.ts';
import {
  raidAttackEffect,
  type RaidAttackVisual,
} from '../../../content/raid/balance/attack-effects.ts';
import type { HeroCombat, HeroEvents, Hit } from '../heroes/hero-definition.ts';
import {
  RAID_HZ,
  RAID_KNOCKOUT_RECOVERY,
  RAID_KNOCKOUT_VISIBLE_TICKS,
  RAID_KO_HEAL_TRAVEL,
  raidKnockoutHeal,
  raidRespawnTicks,
  WAGON_HP,
} from '../raid-rules.ts';
import { wagonContact } from '../arena/wagon.ts';
import { applyRaidForcedMotion, raidRunnerHeight } from '../movement/runner-motion.ts';
import type {
  RaidHealingFlight,
  RaidHealthChange,
  RaidKnockout,
  RaidRunner,
  Runner,
} from '../raid-view.ts';
import { raidRespawnProtected } from '../raid-view.ts';
import { applyCrowdControl } from './raid-control.ts';
import { RaidEffectKind } from './raid-effect-kind.ts';
import { RAID_PASSIVES_VERSION } from '../raid-version.ts';
export function raidBossBonusPercent(runners: readonly RaidRunner[], attackingTeam: number) {
  return (
    RAID_KNOCKOUT_RECOVERY.wagonDamageBonusPerEnemy *
    runners.filter((runner) => runner.team !== attackingTeam && runner.respawn > 0).length
  );
}

function chargeRageFromDamage(runner: Runner, damage: number) {
  const rage = runner.rage + raidRageGain(runner.hero, damage, runner.rageLoadout);
  // Many small hits must fill the meter at the same HP threshold as a single hit.
  runner.rage = rage >= 100 - 1e-9 ? 100 : rage;
}

type Contact = Omit<Hit, 'amount'>;
function impactWeight(hit: Contact, damage: number): NonNullable<RaidHealthChange['impact']> {
  if (hit.rule?.recurring || hit.rule?.effectStage === 'periodic') return 'repeated';
  if ((hit.skill !== undefined || hit.from === null) && damage >= RAID_IMPACT_FEEDBACK.heavyDamage)
    return 'heavy';
  return 'light';
}

/** Owns the damage ledger and resolves queued hits in insertion order, including parries. */
export class RaidHitResolution {
  readonly damage: [number, number] = [0, 0];
  readonly #changes: RaidHealthChange[] = [];
  readonly #flights: RaidHealingFlight[] = [];
  readonly #knockouts: RaidKnockout[] = [];
  get knockouts(): readonly RaidKnockout[] {
    return this.#knockouts;
  }
  get healingFlights(): readonly RaidHealingFlight[] {
    return this.#flights;
  }
  get healthChanges(): readonly RaidHealthChange[] {
    return this.#changes;
  }
  readonly #hits: Hit[] = [];
  readonly #contributors: Array<Map<number, number>>;
  private readonly contexts: readonly HeroCombat[];
  private readonly events: (slot: number) => HeroEvents;
  private readonly resetHero: (slot: number) => void;
  constructor(
    contexts: readonly HeroCombat[],
    events: (slot: number) => HeroEvents,
    resetHero: (slot: number) => void,
  ) {
    this.contexts = contexts;
    this.events = events;
    this.resetHero = resetHero;
    this.#contributors = contexts.map(() => new Map());
  }
  enqueue(hit: Hit) {
    this.#hits.push(hit);
  }
  #record(
    tick: number,
    hit: Contact,
    amount: number,
    visual: RaidAttackVisual,
    details: Pick<
      RaidHealthChange,
      'displayTick' | 'absorbed' | 'school' | 'beforeDefense' | 'afterDefense'
    > = {},
  ) {
    if (!amount && !details.absorbed) return;
    const { from, target } = hit;
    const damage = amount < 0 || !!details.absorbed;
    const runner = target === 'wagon' ? undefined : this.contexts[target]!.self;
    // Only a runner can damage the wagon. Keep the point on the hull nearest the attack.
    const { x, z } = hit.contact ?? runner ?? wagonContact(this.contexts[from!]!.self, tick);
    this.#changes.push({
      tick,
      ...details,
      from,
      target,
      amount,
      visual,
      ...(damage && { impact: impactWeight(hit, -amount) }),
      ...(damage && from !== null && { skill: hit.skill ?? 'basic' }),
      x,
      z,
      elevation: runner ? raidRunnerHeight(runner) : 0,
    });
  }
  heal(tick: number, from: Runner, target: number, amount: number, displayTick?: number) {
    const { self, stats } = this.contexts[target]!;
    const healed = Math.min(amount, stats.hp - self.hp);
    self.hp += healed;
    this.#record(
      tick,
      { from: from.slot, target },
      healed,
      'heal',
      displayTick === undefined ? undefined : { displayTick },
    );
  }
  #sendRecovery(tick: number, killer: Runner, victim: Runner, ally: Runner) {
    if (victim.team === killer.team || ally.team !== killer.team || ally.respawn || ally.hp <= 0)
      return;
    this.#flights.push({
      started: tick,
      arrives: tick + RAID_KO_HEAL_TRAVEL,
      x: victim.x,
      z: victim.z,
      elevation: raidRunnerHeight(victim),
      victim: victim.slot,
      killer: killer.slot,
      target: ally.slot,
    });
  }
  resolve(tick: number) {
    while (this.#knockouts.length && tick - this.#knockouts[0]!.tick >= RAID_KNOCKOUT_VISIBLE_TICKS)
      this.#knockouts.shift();
    for (let i = this.#changes.length - 1; i >= 0; i--) {
      const change = this.#changes[i]!;
      if (tick - (change.displayTick ?? change.tick) >= RAID_HZ) this.#changes.splice(i, 1);
    }
    for (let i = this.#flights.length - 1; i >= 0; i--)
      if (tick >= this.#flights[i]!.arrives) this.#flights.splice(i, 1);
    if (!this.#hits.length) return;
    const firstNewFlight = this.#flights.length;
    // Hits land simultaneously. A knockout in this batch affects hits from the next tick.
    const runners = this.contexts.map((c) => c.self);
    const bonuses = [raidBossBonusPercent(runners, 0), raidBossBonusPercent(runners, 1)] as const;
    const modifiers = this.contexts.map((c) => {
      const passive =
        c.rulesVersion >= 41 ? this.events(c.self.slot).defenseModifiers?.(c) : undefined;
      const { armor, magicResistance, armorPenetrationPercent, magicPenetrationPercent } =
        c.self.modifiers;
      let auraResistance = 0;
      if (c.rulesVersion >= RAID_PASSIVES_VERSION) {
        for (const source of this.contexts) {
          if (source.self.team !== c.self.team || source.self.respawn || source.self.hp <= 0)
            continue;
          const bonus = this.events(source.self.slot).magicResistanceAura?.(source, c.self) ?? 0;
          auraResistance = Math.max(auraResistance, bonus);
        }
      }
      return {
        armor: (passive?.armor ?? 0) + (armor ?? 0),
        magicResistance: (passive?.magicResistance ?? 0) + (magicResistance ?? 0) + auraResistance,
        armorPenetrationPercent:
          (passive?.armorPenetrationPercent ?? 0) + (armorPenetrationPercent ?? 0),
        magicPenetrationPercent:
          (passive?.magicPenetrationPercent ?? 0) + (magicPenetrationPercent ?? 0),
      };
    });
    const drained = new Map<Runner, number>();
    for (const hit of this.#hits) {
      const attacker = hit.from === null ? undefined : this.contexts[hit.from]?.self;
      const victim = hit.target === 'wagon' ? undefined : this.contexts[hit.target]?.self;
      const source = attacker && this.contexts[attacker.slot];
      const outgoing = attacker && this.events(attacker.slot);
      const control = hit.rule?.control;
      const effect = attacker
        ? raidAttackEffect(attacker.hero, hit.skill ?? 'basic', {
            shieldMode:
              control?.some((status) => status.kind === RaidEffectKind.Taunt) ||
              attacker.heroView.shieldMode,
            stage: hit.rule?.effectStage,
          })
        : undefined;
      if (victim) {
        if (victim.respawn || raidRespawnProtected(victim, tick)) continue;
        const blocked = this.events(victim.slot).onIncomingHit?.(
          this.contexts[victim.slot]!,
          hit,
          effect?.damage,
        );
        if (blocked) {
          if (blocked !== true) chargeRageFromDamage(victim, hit.amount * blocked.rageMultiplier);
          continue;
        }
      }
      const base =
        source && outgoing?.onOutgoingHit
          ? outgoing.onOutgoingHit(source, hit, victim)
          : hit.amount;
      const visual = effect?.visual ?? 'lightning';
      if (hit.target === 'wagon') {
        if (attacker) {
          const boosted = Math.round((base * (100 + bonuses[attacker.team])) / 100);
          const damage = Math.min(boosted, WAGON_HP - this.damage[attacker.team]);
          this.damage[attacker.team] += damage;
          attacker.wagonDamage += damage;
          this.#record(tick, hit, -damage, visual);
          if (hit.designated && damage > 0) attacker.lastStrike = 'wagon';
        }
        continue;
      }
      if (!victim) continue;
      const school =
        attacker && attacker.team !== victim.team && effect
          ? raidDamageSchool(effect.damage)
          : undefined;
      const resisted =
        school && attacker
          ? raidChampionDamage(
              victim.hero,
              school,
              base,
              modifiers[victim.slot],
              modifiers[attacker.slot],
            )
          : base;
      let remaining = this.events(victim.slot).onIncomingDamage?.(resisted) ?? resisted;
      let absorbed = 0;
      if (!hit.rule?.piercesShield) {
        if (victim.shield) remaining = Math.ceil(remaining / 2);
        if (victim.barrier) {
          absorbed = Math.min(remaining, victim.barrier.amount);
          victim.barrier.amount -= absorbed;
          remaining -= absorbed;
          if (!victim.barrier.amount) victim.barrier = null;
        }
      }
      // A training target reports the full post-defense hit and resets for the next strike.
      const damage = victim.trainingDummy ? remaining : Math.min(victim.hp, remaining);
      victim.hp -= damage;
      if (victim.trainingDummy && victim.hp <= 0) victim.hp = this.contexts[victim.slot]!.stats.hp;
      this.#record(tick, hit, damage ? -damage : 0, visual, {
        ...(absorbed > 0 && { absorbed }),
        ...(school && { school, beforeDefense: base, afterDefense: resisted }),
      });
      if (attacker && hit.designated && damage > 0) attacker.lastStrike = victim.slot;
      chargeRageFromDamage(victim, damage);
      const contributors = this.#contributors[victim.slot]!;
      if (hit.rule && !this.contexts[victim.slot]!.controlImmune()) {
        if (control) applyCrowdControl(victim, control, tick, attacker?.slot ?? null);
        if (attacker && hit.rule.forcedMotion)
          applyRaidForcedMotion(victim, attacker, hit.rule.forcedMotion);
      }
      if (attacker) {
        const drain =
          hit.skill === undefined
            ? attacker.modifiers.basicDrainPercent
            : attacker.modifiers.skillDrainPercent;
        if (drain && damage > 0 && attacker.team !== victim.team)
          drained.set(attacker, (drained.get(attacker) ?? 0) + (damage * drain) / 100);
        contributors.set(attacker.slot, tick);
        outgoing?.onDamageDealt?.(this.contexts[attacker.slot]!, hit, victim, damage);
      }
      if (victim.hp === 0) {
        const assists: number[] = [];
        if (attacker) {
          attacker.kills++;
          this.#sendRecovery(tick, attacker, victim, attacker);
          for (const [slot, lastHitTick] of contributors)
            if (
              slot !== attacker.slot &&
              tick - lastHitTick <= RAID_KNOCKOUT_RECOVERY.assistWindowSeconds * RAID_HZ
            ) {
              this.contexts[slot]!.self.assists++;
              assists.push(slot);
              this.#sendRecovery(tick, attacker, victim, runners[slot]!);
            }
        }
        this.#knockouts.push({
          tick,
          attacker: attacker?.slot ?? null,
          victim: victim.slot,
          assists,
        });
        contributors.clear();
        victim.deaths++;
        victim.castInterruptions++;
        victim.silenced = 0;
        victim.slows.length = 0;
        victim.stunned = victim.launchDuration = 0;
        victim.staggered = victim.staggerGuard = 0;
        victim.hasteTicks = 0;
        victim.blindUntil = victim.controlGuardUntil = 0;
        victim.respawn = raidRespawnTicks(victim.deaths);
        victim.jumping = 0;
        victim.air = null;
        victim.barrier = null;
        victim.taunt = null;
        victim.leap = null;
        victim.dash = null;
        this.resetHero(victim.slot);
        victim.spin = null;
        victim.side = 0;
        victim.brake = 0;
        victim.appliedBrake = 0;
      }
    }
    this.#hits.length = 0;
    for (const [attacker, healed] of drained)
      if (!attacker.respawn && attacker.hp > 0)
        this.heal(tick, attacker, attacker.slot, Math.round(healed));
    // Apply once, after simultaneous damage. Original footage shows the HP bar filling before contact.
    let kept = 0;
    for (let i = 0; i < this.#flights.length; i++) {
      const flight = this.#flights[i]!;
      const target = this.contexts[flight.target]!;
      if (target.self.respawn) continue;
      if (i >= firstNewFlight) {
        if (target.self.hp >= target.stats.hp) continue;
        this.heal(
          tick,
          runners[flight.killer]!,
          flight.target,
          raidKnockoutHeal(target.stats.hp, flight.target !== flight.killer),
          flight.arrives,
        );
      }
      this.#flights[kept++] = flight;
    }
    this.#flights.length = kept;
  }
}
