import { applyStatEffects, statEffectTotals, sumStatChanges } from '../stat-effects.ts';
import { afflict, lingeringHit } from '../affliction.ts';
import { grownPower } from '../combat-loadout.ts';
import { rageGain } from '#content/combat/hero-rage.ts';
import { combatImpactFeedback } from '#content/combat/impact-feedback.ts';
import { championDamage, damageTypeOf } from '#content/combat/hero-defenses.ts';
import { applyDamage, damageAfterDefense, DamageType, scaledDamage } from './damage.ts';
import { EliminationLog } from './elimination-log.ts';
import { criticalMultiplier, criticalRoll, isCritical } from './critical.ts';
import { combatAttackEffect, type CombatAttackVisual } from '#content/combat/attack-effects.ts';
import type { HeroCombat, HeroEvents, Hit } from '../../heroes/hero-definition.ts';
import { heroDefinition } from '../../heroes/hero-catalog.ts';
import type { CombatSkillDefinition } from '../skills/skill-rule.ts';
import type { ForcedMotion } from '../attack-rule.ts';
import {
  respawnProtected,
  untargetable,
  type CombatPoint,
  type Combatant,
  type HealingFlight,
  type HealthChange,
  type Skill,
} from '../combat-state.ts';
import { applyAuthoredCrowdControl, clearCrowdControl, controlAtRank } from '../crowd-control.ts';
import { skillRank } from '../skill-amount.ts';
import { CombatEffectKind } from '../effect-kind.ts';
import {
  deployableActive,
  isDeploymentTarget,
  type DeploymentTargetId,
  type Deployable,
} from '../deployables.ts';
function chargeRageFromDamage(combatant: Combatant, damage: number) {
  const rage = combatant.rage + rageGain(combatant.hero, damage, combatant.rageLoadout);
  // Many small hits must fill the meter at the same HP threshold as a single hit.
  combatant.rage = rage >= 100 - 1e-9 ? 100 : rage;
}

type Contact = Omit<Hit, 'amount'>;
type DeployableHit = Pick<Hit, 'amount' | 'skill' | 'rule'> & {
  from: number;
  target: DeploymentTargetId;
};

function isDeployableHit(hit: Hit | DeployableHit): hit is DeployableHit {
  return isDeploymentTarget(hit.target);
}

function impactWeight(hit: Contact, damage: number): NonNullable<HealthChange['impact']> {
  if (hit.rule?.recurring || hit.rule?.effectStage === 'periodic') return 'repeated';
  if ((hit.skill !== undefined || hit.from === null) && damage >= combatImpactFeedback.heavyDamage)
    return 'heavy';
  return 'light';
}

export interface CombatHitRules {
  readonly knockoutVisibleTicks: number;
  readonly assistWindowTicks: number;
  respawnTicks(deaths: number, victim: Combatant): number;
  height(combatant: Combatant): number;
  forceMotion(combatant: Combatant, attacker: Combatant, motion: ForcedMotion): void;
  /**
   * Ticks a combatant shrugs off further basic hits after one lands, so a crowd biting at once
   * hurts as one bite. Zero or absent: every hit lands, as between heroes.
   */
  basicHitGuardTicks?(victim: Combatant): number;
  readonly recovery?: {
    readonly flightTicks: number;
    heal(maxHp: number, assist: boolean): number;
  };
  readonly objective?: {
    beginHits(combatants: readonly Combatant[]): void;
    strike(attacker: Combatant, amount: number, damageType: DamageType): number;
    contact(attacker: CombatPoint, tick: number): CombatPoint;
  };
}

/** Resolves queued hits in insertion order, including parries. */
export class CombatHitResolution {
  readonly #changes: HealthChange[] = [];
  /** The tick each combatant stops shrugging off basic hits, by slot. */
  readonly #basicGuardUntil: number[] = [];
  readonly #flights: HealingFlight[] = [];
  readonly #knockouts: EliminationLog;
  readonly #tickRate: number;
  get knockouts() {
    return this.#knockouts.events;
  }
  get healingFlights(): readonly HealingFlight[] {
    return this.#flights;
  }
  get healthChanges(): readonly HealthChange[] {
    return this.#changes;
  }
  readonly #hits: Array<Hit | DeployableHit> = [];
  readonly #contributors: Array<Map<number, number>>;
  readonly #rules: CombatHitRules;
  private readonly contexts: readonly HeroCombat[];
  private readonly events: (slot: number) => HeroEvents;
  private readonly resetHero: (slot: number) => void;
  private readonly deploymentOf: (id: DeploymentTargetId) => Deployable | undefined;
  private readonly skill: (combatant: Combatant, slot: Skill) => CombatSkillDefinition;
  constructor(
    contexts: readonly HeroCombat[],
    events: (slot: number) => HeroEvents,
    resetHero: (slot: number) => void,
    rules: CombatHitRules,
    deploymentOf: (id: DeploymentTargetId) => Deployable | undefined = () => undefined,
    skill: (combatant: Combatant, slot: Skill) => CombatSkillDefinition = (combatant, slot) =>
      heroDefinition(combatant.hero).skills[slot],
  ) {
    this.contexts = contexts;
    this.events = events;
    this.resetHero = resetHero;
    this.#rules = rules;
    this.deploymentOf = deploymentOf;
    this.skill = skill;
    this.#tickRate = contexts[0]?.tickRate ?? 30;
    this.#knockouts = new EliminationLog(rules.knockoutVisibleTicks);
    this.#contributors = contexts.map(() => new Map());
  }
  enqueue(hit: Hit | DeployableHit) {
    this.#hits.push(hit);
  }
  #record(
    tick: number,
    hit: Contact,
    amount: number,
    visual: CombatAttackVisual,
    details: Pick<
      HealthChange,
      | 'displayTick'
      | 'absorbed'
      | 'damageType'
      | 'beforeDefense'
      | 'afterDefense'
      | 'skill'
      | 'critical'
    > = {},
  ) {
    if (!amount && !details.absorbed) return;
    const { from, target } = hit;
    const damage = amount < 0 || !!details.absorbed;
    const combatant = typeof target === 'number' ? this.contexts[target]!.self : undefined;
    const point =
      hit.contact ?? combatant ?? this.#rules.objective?.contact(this.contexts[from!]!.self, tick);
    if (!point) return;
    const { x, z } = point;
    this.#changes.push({
      tick,
      ...details,
      from,
      target,
      amount,
      visual,
      ...(damage && { impact: impactWeight(hit, -amount) }),
      ...(hit.rule?.lingering && { lingering: true as const }),
      ...(damage && from !== null && { skill: hit.skill ?? 'basic' }),
      x,
      z,
      elevation: combatant ? combatant.floor + this.#rules.height(combatant) : 0,
    });
  }
  heal(
    tick: number,
    from: Combatant,
    target: number,
    amount: number,
    details?: Pick<HealthChange, 'displayTick' | 'skill'>,
  ) {
    const { self, stats } = this.contexts[target]!;
    const healed = Math.min(amount, stats.hp - self.hp);
    self.hp += healed;
    this.#record(tick, { from: from.slot, target }, healed, 'heal', details);
  }
  #sendRecovery(tick: number, killer: Combatant, victim: Combatant, ally: Combatant) {
    const recovery = this.#rules.recovery;
    if (
      !recovery ||
      victim.team === killer.team ||
      ally.team !== killer.team ||
      ally.respawn ||
      ally.hp <= 0
    )
      return;
    this.#flights.push({
      started: tick,
      arrives: tick + recovery.flightTicks,
      x: victim.x,
      z: victim.z,
      elevation: victim.floor + this.#rules.height(victim),
      victim: victim.slot,
      killer: killer.slot,
      target: ally.slot,
    });
  }
  resolve(tick: number) {
    this.#knockouts.prune(tick);
    for (let i = this.#changes.length - 1; i >= 0; i--) {
      const change = this.#changes[i]!;
      if (tick - (change.displayTick ?? change.tick) >= this.#tickRate) this.#changes.splice(i, 1);
    }
    for (let i = this.#flights.length - 1; i >= 0; i--)
      if (tick >= this.#flights[i]!.arrives) this.#flights.splice(i, 1);
    if (!this.#hits.length) return;
    const firstNewFlight = this.#flights.length;
    // Hits land simultaneously. A knockout in this batch affects hits from the next tick.
    const combatants = this.contexts.map((c) => c.self);
    this.#rules.objective?.beginHits(combatants);
    // Every combatant's numbers for this batch: gear, its own passives, the strongest ally aura
    // and the buffs and debuffs on it (docs/architecture/COMBAT.md#피해-계산).
    const modifiers = this.contexts.map((c) => {
      let auraResistance = 0;
      for (const source of this.contexts) {
        if (source.self.team !== c.self.team || source.self.respawn || source.self.hp <= 0)
          continue;
        const bonus = this.events(source.self.slot).magicResistanceAura?.(source, c.self) ?? 0;
        auraResistance = Math.max(auraResistance, bonus);
      }
      return sumStatChanges(
        c.self.modifiers,
        this.events(c.self.slot).passiveStats?.(c),
        { magicResistance: auraResistance },
        statEffectTotals(c.self, tick),
      );
    });
    const drained = new Map<Combatant, number>();
    // How many attacks that could crit each attacker has made this tick, for its next roll.
    const attacks = new Map<number, number>();
    for (const hit of this.#hits) {
      if (isDeployableHit(hit)) {
        const deployable = this.deploymentOf(hit.target);
        if (
          deployable &&
          deployableActive(deployable, tick) &&
          deployable.vitals.team !== this.contexts[hit.from]!.self.team
        ) {
          const attacker = this.contexts[hit.from]!.self;
          const defense = deployable.vitals.defense;
          let amount = Math.round(hit.amount);
          if (defense) {
            const effect =
              hit.skill === undefined
                ? combatAttackEffect(attacker.hero, 'basic')
                : this.skill(attacker, hit.skill).effect({
                    shieldMode: attacker.heroView.shieldMode,
                    stage: hit.rule?.effectStage,
                  });
            const magic = damageTypeOf(effect.damage) === DamageType.magic;
            const stats = modifiers[attacker.slot]!;
            amount = damageAfterDefense(
              hit.amount,
              0,
              (magic ? defense.magicResistance : defense.armor) ?? 0,
              (magic ? stats.magicPenetrationPercent : stats.armorPenetrationPercent) ?? 0,
              (magic ? stats.magicPenetration : stats.armorPenetration) ?? 0,
            );
          }
          deployable.vitals.hp = Math.max(0, deployable.vitals.hp - Math.max(0, amount));
        }
        continue;
      }
      const attacker = hit.from === null ? undefined : this.contexts[hit.from]?.self;
      const victim = typeof hit.target === 'number' ? this.contexts[hit.target]?.self : undefined;
      const source = attacker && this.contexts[attacker.slot];
      const outgoing = attacker && this.events(attacker.slot);
      const control = hit.rule?.control;
      const effect = !attacker
        ? undefined
        : hit.skill === undefined
          ? combatAttackEffect(attacker.hero, 'basic')
          : this.skill(attacker, hit.skill).effect({
              shieldMode:
                control?.some((status) => status.kind === CombatEffectKind.Taunt) ||
                attacker.heroView.shieldMode,
              stage: hit.rule?.effectStage,
            });
      if (victim) {
        if (victim.respawn || respawnProtected(victim, tick)) continue;
        // An untargetable body takes nothing hostile; an ally's help still reaches it.
        if (untargetable(victim, tick) && attacker?.team !== victim.team) continue;
        const guard =
          hit.skill === undefined && attacker && !hit.rule?.lingering
            ? this.#rules.basicHitGuardTicks?.(victim)
            : 0;
        if (guard) {
          if (tick < (this.#basicGuardUntil[victim.slot] ?? 0)) continue;
          this.#basicGuardUntil[victim.slot] = tick + guard;
        }
        const blocked = this.events(victim.slot).onIncomingHit?.(
          this.contexts[victim.slot]!,
          hit,
          hit.environmental
            ? (hit.damageType ?? DamageType.physical)
            : damageTypeOf(effect?.damage ?? 'unconfirmed'),
        );
        if (blocked) {
          if (blocked !== true) chargeRageFromDamage(victim, hit.amount * blocked.rageMultiplier);
          continue;
        }
      }
      // Damage dealt scales the raw hit, then the attacker's bonus against this kind of target;
      // a hero's own rules then add to it.
      const dealt = attacker ? modifiers[attacker.slot]!.damageDealtPercent : 0;
      let against = 0;
      for (const bonus of outgoing?.targetDamage ?? []) {
        if (
          bonus.hits === 'skills'
            ? hit.skill === undefined
            : bonus.hits === 'basic' && hit.skill !== undefined
        )
          continue;
        const objective = typeof hit.target !== 'number';
        if (bonus.target === 'objective' ? objective : !!victim && this.#rules.height(victim) > 0)
          against += bonus.percent;
      }
      const scaled = scaledDamage(scaledDamage(hit.amount, dealt), against);
      const raw = scaled === hit.amount ? hit : { ...hit, amount: scaled };
      const ruled =
        // What an earlier hit left behind is not a fresh attack: the attacker's own hit rules
        // (combos, marks, extensions) do not see it.
        source && outgoing?.onOutgoingHit && !hit.rule?.lingering
          ? outgoing.onOutgoingHit(source, raw, victim)
          : raw.amount;
      // A basic attack, or a skill that lands as one, can crit a foe or the objective.
      let critical = false;
      if (
        attacker &&
        !hit.environmental &&
        !hit.rule?.lingering &&
        (hit.skill === undefined || hit.rule?.inheritsBasicHit) &&
        (!victim || victim.team !== attacker.team)
      ) {
        const order = attacks.get(attacker.slot) ?? 0;
        attacks.set(attacker.slot, order + 1);
        critical = isCritical(
          criticalRoll(tick, attacker.slot, hit.target, order),
          modifiers[attacker.slot]!.criticalChancePercent,
        );
      }
      const base = critical ? ruled * criticalMultiplier : ruled;
      const visual = effect?.visual ?? 'lightning';
      if (typeof hit.target !== 'number') {
        if (attacker && this.#rules.objective) {
          const scale = hit.rule?.objectiveDamageScale;
          const amount = scale === undefined ? base : Math.round(base * scale);
          const damage = this.#rules.objective.strike(
            attacker,
            amount,
            damageTypeOf(effect?.damage ?? 'unconfirmed'),
          );
          this.#record(tick, hit, -damage, visual, critical ? { critical: true } : {});
          if (hit.designated && damage > 0) attacker.lastStrike = hit.target;
        }
        continue;
      }
      if (!victim) continue;
      const damageType =
        attacker && attacker.team !== victim.team && effect
          ? damageTypeOf(effect.damage)
          : undefined;
      const resisted =
        damageType && attacker
          ? championDamage(
              victim.hero,
              damageType,
              base,
              modifiers[victim.slot],
              modifiers[attacker.slot],
            )
          : base;
      // A taunted attacker can deal less to the one who taunted it (Magnus, 6/17 patch).
      const taunt = attacker?.taunt;
      const towardTaunter =
        taunt && taunt.from === victim.slot && taunt.until > tick
          ? (taunt.damageToSourcePercent ?? 0)
          : 0;
      const incoming = scaledDamage(
        scaledDamage(resisted, modifiers[victim.slot]!.damageTakenPercent),
        towardTaunter,
      );
      const piercesShield = hit.rule?.piercesShield;
      const guarded = !piercesShield && victim.shield ? Math.ceil(incoming / 2) : incoming;
      const { hpLost, absorbed, remaining } = applyDamage(victim, guarded, piercesShield);
      // A training target reports the full post-defense hit and resets for the next strike.
      const damage = victim.trainingDummy ? remaining : hpLost;
      if (victim.trainingDummy && victim.hp <= 0) victim.hp = this.contexts[victim.slot]!.stats.hp;
      this.#record(tick, hit, damage ? -damage : 0, visual, {
        ...(absorbed > 0 && { absorbed }),
        ...(damageType && { damageType, beforeDefense: base, afterDefense: resisted }),
        ...(critical && { critical: true as const }),
      });
      if (attacker && hit.designated && damage > 0) attacker.lastStrike = victim.slot;
      chargeRageFromDamage(victim, damage);
      const contributors = this.#contributors[victim.slot]!;
      if (hit.rule && !this.contexts[victim.slot]!.controlImmune()) {
        if (control)
          applyAuthoredCrowdControl(
            victim,
            attacker && hit.skill !== undefined && hit.skill !== 3
              ? controlAtRank(control, skillRank(attacker.rageLoadout, hit.skill))
              : control,
            tick,
            attacker?.slot ?? null,
            this.#tickRate,
          );
        if (attacker && hit.rule.forcedMotion)
          this.#rules.forceMotion(victim, attacker, hit.rule.forcedMotion);
      }
      // A defense break or a vulnerability is no crowd control: an unstoppable target takes it.
      const statEffects = hit.rule?.statEffects;
      if (statEffects && victim.hp > 0)
        applyStatEffects(victim, statEffects, tick, attacker?.slot ?? null, this.#tickRate);
      // An element laid over the attack leaves what it leaves, on foes that still stand.
      const infused = hit.infusion;
      if (infused?.onHit && attacker && attacker.team !== victim.team && victim.hp > 0)
        attacker.afflictions = afflict(
          attacker.afflictions,
          {
            key: infused.id,
            target: victim.slot,
            element: infused.element,
            skill: hit.skill,
            amount: grownPower(attacker, hit.skill) * infused.onHit.powerScale,
            hit: lingeringHit(infused.onHit.powerScale),
            everyTicks: this.#tickRate,
            pulses: Math.max(1, Math.round(infused.onHit.seconds)),
          },
          tick,
        );
      if (attacker) {
        const drain =
          hit.skill === undefined || hit.rule?.inheritsBasicHit
            ? attacker.modifiers.basicDrainPercent
            : attacker.modifiers.skillDrainPercent;
        if (drain && damage > 0 && attacker.team !== victim.team)
          drained.set(attacker, (drained.get(attacker) ?? 0) + (damage * drain) / 100);
        contributors.set(attacker.slot, tick);
        if (!hit.rule?.lingering)
          outgoing?.onDamageDealt?.(this.contexts[attacker.slot]!, hit, victim, damage);
      }
      if (victim.hp === 0) {
        const assists: number[] = [];
        if (attacker) {
          attacker.kills++;
          this.#sendRecovery(tick, attacker, victim, attacker);
          for (const [slot, lastHitTick] of contributors)
            if (slot !== attacker.slot && tick - lastHitTick <= this.#rules.assistWindowTicks) {
              this.contexts[slot]!.self.assists++;
              assists.push(slot);
              this.#sendRecovery(tick, attacker, victim, combatants[slot]!);
            }
        }
        this.#knockouts.record({
          tick,
          attacker: attacker?.slot ?? null,
          victim: victim.slot,
          assists,
        });
        contributors.clear();
        victim.deaths++;
        victim.castInterruptions++;
        clearCrowdControl(victim);
        victim.statEffects.length = 0;
        // What it kept burning on others goes out with it, as a hero's own state always did.
        victim.afflictions.length = 0;
        victim.hasteTicks = 0;
        victim.controlGuardUntil = 0;
        victim.untargetableUntil = 0;
        victim.respawn = this.#rules.respawnTicks(victim.deaths, victim);
        victim.jumping = 0;
        delete victim.jumpLock;
        victim.air = null;
        victim.barrier = null;
        victim.leap = null;
        victim.dash = null;
        this.resetHero(victim.slot);
        victim.spin = null;
        victim.side = 0;
        victim.brake = 0;
        victim.yaw = 0;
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
          combatants[flight.killer]!,
          flight.target,
          this.#rules.recovery!.heal(target.stats.hp, flight.target !== flight.killer),
          { displayTick: flight.arrives },
        );
      }
      this.#flights[kept++] = flight;
    }
    this.#flights.length = kept;
  }
}
