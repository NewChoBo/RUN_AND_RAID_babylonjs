import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { attackFrameTicks } from '#content/combat/attack-timing.ts';
import type { CombatSoundId } from '#content/combat/sound-assets.ts';
import { actionLocked } from './crowd-control.ts';
import type { CombatSkillDefinition } from './skills/skill-rule.ts';
import { skillAimKind } from './skills/skill-input.ts';
import type { HeroCombat, HeroRuntime } from '../heroes/hero-definition.ts';
import { combatantHeight } from './combatant-height.ts';
import { isAirborne } from './movement/air-timing.ts';
import { areaRadius } from './attack-area.ts';
import { secondsToTicks } from '../session/tick-time.ts';
import { attackArea, attackWindupTicks, isProjectileAttack } from './attack-rule.ts';
import type {
  CombatAction,
  CombatAreaImpact,
  CombatPoint,
  Combatant,
  Skill,
} from './combat-state.ts';
import type { HomingShotView } from './projectiles/homing-shots.ts';

type CombatActionCue = Omit<
  CombatAction,
  | 'facing'
  | 'cancelledAt'
  | 'releaseTick'
  | 'recoveryUntil'
  | 'trackedTarget'
  | 'flightTrace'
  | 'impactOrigin'
  | 'motionImpact'
  | 'footprint'
  | 'sound'
> & {
  facing?: number;
  cancelledAt?: number;
  releaseTick?: number;
  recoveryUntil?: number;
  trackedTarget?: CombatAction['trackedTarget'];
  flightTrace?: CombatAction['flightTrace'];
  impactOrigin?: CombatPoint;
  motionImpact?: CombatAction['motionImpact'];
  footprint?: CombatAction['footprint'];
  sound: { readonly clip: CombatSoundId; tick: number };
};
interface ScheduledRelease {
  cue: CombatActionCue;
  afterHits: boolean;
  release: () => void;
  track?: () => void;
}
const releaseSoundKeys = { basic: 'basic', 0: 'q', 1: 'w', 2: 'e', 3: 'r' } as const;

/** Combat cues and windups share a lifetime on the authoritative match clock. */
export class CombatActionTimeline {
  #sequence = 0;
  readonly #actions: CombatActionCue[] = [];
  readonly #areaImpacts: CombatAreaImpact[] = [];
  readonly #charging = new Map<number, ScheduledRelease>();
  readonly #combatants: readonly Combatant[];
  readonly #heroes: readonly HeroRuntime[];

  readonly #skill: (combatant: Combatant, slot: Skill) => CombatSkillDefinition;

  constructor(
    combatants: readonly Combatant[],
    heroes: readonly HeroRuntime[],
    skill: (combatant: Combatant, slot: Skill) => CombatSkillDefinition,
  ) {
    this.#skill = skill;
    this.#combatants = combatants;
    this.#heroes = heroes;
  }

  get actions(): readonly CombatActionCue[] {
    return this.#actions;
  }
  get areaImpacts(): readonly CombatAreaImpact[] {
    return this.#areaImpacts;
  }
  recordAreaImpact(impact: CombatAreaImpact) {
    this.#areaImpacts.push(impact);
  }
  clearAreaImpacts(slot: number, skill: Skill, fromTick: number) {
    for (let index = this.#areaImpacts.length - 1; index >= 0; index--) {
      const impact = this.#areaImpacts[index]!;
      if (impact.tick < fromTick) break;
      if (impact.slot === slot && impact.skill === skill) this.#areaImpacts.splice(index, 1);
    }
  }

  pending(slot: number) {
    return this.#charging.get(slot);
  }

  cancelSuperseded(slot: number, previous: ScheduledRelease, tick: number) {
    previous.cue.cancelledAt = tick;
    if (this.#charging.get(slot) === previous) this.#charging.delete(slot);
  }

  cancelSkill(slot: number, skill: Skill, tick: number) {
    for (let i = this.#actions.length - 1; i >= 0; i--) {
      const cue = this.#actions[i]!;
      if (cue.slot !== slot || cue.skill !== skill) continue;
      cue.cancelledAt = tick;
      return;
    }
  }

  cancelPendingFields(slot: number, tick: number) {
    for (const cue of this.#actions)
      if (cue.slot === slot && (cue.fieldImpactTick ?? 0) > tick) cue.cancelledAt = tick;
  }

  prune(tick: number, homing: readonly HomingShotView<unknown, Skill | 'basic', unknown>[]) {
    if (this.#areaImpacts.length) {
      const impactRetention = secondsToTicks(0.5, this.#combatants[0]!.tickRate);
      while (this.#areaImpacts.length && tick - this.#areaImpacts[0]!.tick >= impactRetention)
        this.#areaImpacts.shift();
    }
    while (this.#actions.length) {
      const first = this.#actions[0]!;
      const fieldDelay = (first.fieldImpactTick ?? first.tick) - first.tick;
      const trace = first.flightTrace;
      const traceEnd = trace
        ? trace.tick - first.tick + Math.ceil(trace.range / trace.metresPerTick) + trace.fadeTicks
        : 0;
      const recovery = (first.recoveryUntil ?? first.tick) - first.tick;
      const contact = first.motionImpact;
      // Readers can be catching up after the action's movement or flight has ended.
      const contactEnd =
        contact && contact !== 'pending'
          ? contact.tick - first.tick + secondsToTicks(1, this.#combatants[first.slot]!.tickRate)
          : 0;
      if (
        tick - first.tick <
          Math.max(
            40,
            (first.fieldTicks ?? 0) + 4,
            fieldDelay + 28,
            (first.lineTicks ?? 0) + 28,
            traceEnd,
            recovery,
            contactEnd,
          ) ||
        this.#charging.get(first.slot)?.cue === first ||
        (first.attackKind === 'homing' &&
          homing.some(
            (shot) =>
              shot.caster === first.slot &&
              shot.skill === first.skill &&
              shot.launchTick === first.releaseTick,
          ))
      )
        break;
      this.#actions.shift();
    }
  }
  record(
    combat: HeroCombat,
    skill: CombatAction['skill'],
    point: CombatPoint,
    phase?: CombatAction['phase'],
    detail?: Pick<
      CombatAction,
      | 'lines'
      | 'lineTicks'
      | 'carriedBy'
      | 'followUp'
      | 'comboStep'
      | 'basicSpeed'
      | 'basicContactSeconds'
      | 'facing'
      | 'motionImpact'
      | 'projectile'
      | 'trackedTarget'
    >,
  ) {
    const r = combat.self;
    const tick = combat.tick();
    const target = this.#combatants.find((other) => other === point);
    const rule = skill === 'basic' ? undefined : this.#skill(r, skill);
    const attack = rule?.attack;
    const fieldDelay =
      attack?.kind === 'field' ? attackFrameTicks(attack.hitDelayTicks ?? 0, combat.tickRate) : 0;
    const fieldPulse =
      attack?.kind === 'field' && attack.pulse
        ? attackFrameTicks(attack.pulse.intervalTicks, combat.tickRate)
        : undefined;
    const fieldFirstPulse =
      attack?.kind === 'field' && attack.pulse?.firstTicks !== undefined
        ? attackFrameTicks(attack.pulse.firstTicks, combat.tickRate)
        : fieldPulse;
    const castArea = attack?.kind === 'area' && attack.on === 'cast';
    const area =
      attack &&
      (castArea || phase !== 'dash') &&
      !(attack.kind === 'none' && attack.areaCenter) &&
      !(attack.kind === 'area' && attack.on === 'counter')
        ? attackArea(attack)
        : undefined;
    const action: CombatActionCue = {
      id: ++this.#sequence,
      tick,
      slot: r.slot,
      hero: r.hero,
      skill,
      visual: rule
        ? rule.effect({
            stage: 'cast',
            allied: (rule.kind === 'ward' || rule.kind === 'target') && target?.team === r.team,
            shieldMode: r.heroView.shieldMode,
          }).visual
        : combatAttackEffect(r.hero, 'basic').visual,
      ...(rule && {
        skillId: rule.id,
        fx: rule.fx,
        aimKind: skillAimKind(rule),
        attackKind: rule.attack.kind,
      }),
      sound: {
        clip: this.#heroes[r.slot]!.events.releaseSounds?.[releaseSoundKeys[skill]] ?? 'blade',
        tick:
          tick +
          (attack && isProjectileAttack(attack)
            ? (attackWindupTicks(attack, combat.tickRate) ?? 0)
            : fieldDelay),
      },
      phase,
      ...(fieldDelay && { fieldImpactTick: tick + fieldDelay }),
      ...(attack?.kind === 'field' &&
        attack.pulse &&
        fieldPulse !== undefined && {
          fieldPulse,
          fieldFirstPulse,
          fieldTicks: fieldFirstPulse! + fieldPulse * (attack.pulse.count - 1),
        }),
      ...(attack?.kind === 'field' &&
        attack.pulse?.effect.kind === 'damageEnemies' &&
        attack.pulse.effect.radius !== undefined && { fieldHitRadius: attack.pulse.effect.radius }),
      ...detail,
      from: { x: r.x, z: r.z },
      footprint: area
        ? {
            radius: areaRadius(area, combat),
            halfAngle: area.kind === 'sector' ? area.halfAngle : undefined,
          }
        : undefined,
      fromY: 1 + combatantHeight(r),
      to: { x: point.x, z: point.z },
      toY:
        phase === 'ground' || phase === 'spin' ? 0.08 : target ? 1 + combatantHeight(target) : 1.9,
    };
    this.#actions.push(action);
    return action;
  }
  faceFrom(first: number, facing: number | undefined, target?: CombatAction['trackedTarget']) {
    if (facing === undefined && target === undefined) return;
    for (let i = first; i < this.#actions.length; i++) {
      const cue = this.#actions[i]!;
      if (facing !== undefined) cue.facing = facing;
      if (target !== undefined) cue.trackedTarget = target;
    }
  }
  cancelRelease(slot: number, tick: number) {
    const shot = this.#charging.get(slot);
    if (shot) {
      shot.cue.cancelledAt = tick;
      this.#charging.delete(slot);
    }
  }
  scheduleRelease(
    cue: CombatActionCue,
    tick: number,
    ticks: number,
    release: () => void,
    afterHits = false,
    track?: () => void,
  ) {
    if (!ticks) {
      release();
      return;
    }
    cue.releaseTick = tick + ticks;
    cue.sound.tick = cue.releaseTick;
    this.#charging.set(cue.slot, { cue, release, afterHits, track });
  }
  releaseDue(tick: number, afterHits: boolean) {
    for (const [slot, pending] of this.#charging) {
      if (pending.afterHits !== afterHits) continue;
      const caster = this.#combatants[slot]!;
      if (
        caster.respawn ||
        actionLocked(caster) ||
        (pending.cue.skill === 'basic' && isAirborne(caster))
      )
        this.cancelRelease(slot, tick);
      else if (pending.cue.releaseTick! <= tick) {
        this.#charging.delete(slot);
        pending.release();
      } else pending.track?.();
    }
  }
}
