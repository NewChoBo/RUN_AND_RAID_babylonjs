import { planarDistance } from '../../shared/math.ts';
import type { PawnPosition } from '../pawn/pawn.ts';
import { CombatEffectKind } from './effect-kind.ts';
import type { FieldPulse, HitRule } from './attack-rule.ts';
import type { CrowdControlEffect } from './crowd-control.ts';

interface FieldParticipant<Skill, Target> {
  readonly self: Readonly<PawnPosition> & {
    readonly slot: number;
    readonly team: number;
    readonly respawn: number;
  };
  readonly stats: { readonly power: number };
  damageTargets(center: PawnPosition, radius: number): readonly Target[];
  enemies(center: PawnPosition, radius: number): readonly Target[];
  strike(target: Target, hit: HitRule, skill: Skill): void;
  heal(slot: number, amount: number): void;
}

interface PlacedField<Skill> {
  caster: number;
  started: number;
  origin: PawnPosition;
  radius: number;
  pulse: FieldPulse;
  skill: Skill;
}
type FieldControl<Participant, Target> = (
  participants: readonly Participant[],
  target: Target,
  effects: readonly CrowdControlEffect[],
  tick: number,
  caster: number,
) => void;

/** Each pulse samples its original ground point and the current occupants. */
export class ActiveFields<Skill, Target, Participant extends FieldParticipant<Skill, Target>> {
  #active: PlacedField<Skill>[] = [];
  readonly #groundPointAfter: (point: PawnPosition, ticks: number) => PawnPosition;
  readonly #control: FieldControl<Participant, Target>;

  constructor(
    groundPointAfter: (point: PawnPosition, ticks: number) => PawnPosition,
    control: FieldControl<Participant, Target>,
  ) {
    this.#groundPointAfter = groundPointAfter;
    this.#control = control;
  }
  place(
    caster: number,
    skill: Skill,
    started: number,
    point: PawnPosition,
    radius: number,
    pulse: FieldPulse,
  ) {
    this.#active.push({
      caster,
      skill,
      started,
      origin: { x: point.x, z: point.z },
      radius,
      pulse,
    });
  }
  step(tick: number, participants: readonly Participant[]) {
    if (!this.#active.length) return;
    // Fields may have different lifetimes. Preserve cast order when several pulse in the same tick.
    this.#active = this.#active.filter((field) => {
      const age = tick - field.started;
      const { intervalTicks, count, effect } = field.pulse;
      const finalAge = intervalTicks * count;
      const combat = participants[field.caster]!;
      if (age > 0 && age <= finalAge && age % intervalTicks === 0 && !combat.self.respawn) {
        const center = this.#groundPointAfter(field.origin, age);
        if (effect.kind === 'healAllies') {
          for (const { self: ally } of participants) {
            if (
              ally.team === combat.self.team &&
              !ally.respawn &&
              planarDistance(ally, center) <= field.radius
            )
              combat.heal(ally.slot, combat.stats.power * effect.powerScale);
          }
        } else if (effect.kind === 'damageEnemies') {
          const hit: HitRule = {
            ...effect.hit,
            recurring: count > 1 || undefined,
            ...(effect.pullToCenter && {
              forcedMotion: { kind: CombatEffectKind.Pull, origin: center },
            }),
          };
          for (const id of combat.damageTargets(center, field.radius))
            combat.strike(id, hit, field.skill);
        } else {
          for (const id of combat.enemies(center, field.radius))
            this.#control(participants, id, effect.control, tick, field.caster);
        }
      }
      return age < finalAge;
    });
  }
}
