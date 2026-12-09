import type { AreaReach } from './area-reach.ts';
import { planarDistance } from '../../shared/math.ts';
import type { PawnPosition } from '../pawn/pawn.ts';
import { CombatEffectKind } from './effect-kind.ts';
import type { FieldPulse, ForcedMotion, HitRule } from './attack-rule.ts';
import type { CrowdControlEffect } from './crowd-control.ts';
import { secondsToTicks } from '../session/tick-time.ts';

interface FieldParticipant<Skill, Target> {
  readonly self: Readonly<PawnPosition> & {
    readonly slot: number;
    readonly team: number;
    readonly respawn: number;
  };
  readonly stats: { readonly power: number };
  readonly tickRate: number;
  damageTargets(center: PawnPosition, radius: number, reach?: AreaReach): readonly Target[];
  enemies(center: PawnPosition, radius: number, reach?: AreaReach): readonly Target[];
  strike(target: Target, hit: HitRule, skill: Skill): void;
  heal(slot: number, amount: number): void;
}

interface PlacedField<Skill> {
  caster: number;
  started: number;
  origin: PawnPosition;
  radius: number;
  pulse: FieldPulse;
  reach?: AreaReach;
  skill: Skill;
}
type FieldControl<Participant, Target> = (
  participants: readonly Participant[],
  target: Target,
  effects: readonly CrowdControlEffect[],
  tick: number,
  caster: number,
) => void;
type FieldMotion<Participant, Target> = (
  participants: readonly Participant[],
  target: Target,
  motion: ForcedMotion,
  caster: Participant,
) => void;

/** Each pulse samples its original ground point and the current occupants. */
export class ActiveFields<Skill, Target, Participant extends FieldParticipant<Skill, Target>> {
  #active: PlacedField<Skill>[] = [];
  readonly #groundPointAfter: (point: PawnPosition, ticks: number) => PawnPosition;
  readonly #control: FieldControl<Participant, Target>;
  readonly #forceMotion: FieldMotion<Participant, Target>;

  constructor(
    groundPointAfter: (point: PawnPosition, ticks: number) => PawnPosition,
    control: FieldControl<Participant, Target>,
    forceMotion: FieldMotion<Participant, Target>,
  ) {
    this.#groundPointAfter = groundPointAfter;
    this.#control = control;
    this.#forceMotion = forceMotion;
  }
  place(
    caster: number,
    skill: Skill,
    started: number,
    point: PawnPosition,
    radius: number,
    pulse: FieldPulse,
    reach?: AreaReach,
  ) {
    this.#active.push({
      caster,
      skill,
      started,
      origin: { x: point.x, z: point.z },
      radius,
      reach,
      pulse,
    });
  }
  step(tick: number, participants: readonly Participant[]) {
    if (!this.#active.length) return;
    // Fields may have different lifetimes. Preserve cast order when several pulse in the same tick.
    this.#active = this.#active.filter((field) => {
      const age = tick - field.started;
      const { intervalTicks, count, effect, attraction } = field.pulse;
      const firstTicks = field.pulse.firstTicks ?? intervalTicks;
      const finalAge = firstTicks + intervalTicks * (count - 1);
      const combat = participants[field.caster]!;
      if (age <= 0 || age > finalAge || combat.self.respawn) return age < finalAge;
      const pullInterval = attraction
        ? Math.max(1, secondsToTicks(attraction.intervalSeconds, combat.tickRate))
        : 0;
      const pull = attraction && age % pullInterval === 0;
      const pulse = age >= firstTicks && (age - firstTicks) % intervalTicks === 0;
      if (pull || pulse) {
        const center = this.#groundPointAfter(field.origin, age);
        if (pulse && effect.kind === 'healAllies') {
          for (const { self: ally } of participants) {
            if (
              ally.team === combat.self.team &&
              !ally.respawn &&
              planarDistance(ally, center) <= field.radius
            )
              combat.heal(ally.slot, combat.stats.power * effect.powerScale);
          }
        } else if (pulse && effect.kind === 'damageEnemies') {
          const hit: HitRule = {
            ...effect.hit,
            recurring: count > 1 || undefined,
            ...(effect.pullToCenter && {
              forcedMotion: { kind: CombatEffectKind.Pull, origin: center },
            }),
          };
          for (const id of combat.damageTargets(center, effect.radius ?? field.radius, field.reach))
            combat.strike(id, hit, field.skill);
        } else if (pulse && effect.kind === 'controlEnemies') {
          for (const id of combat.enemies(center, field.radius, field.reach))
            this.#control(participants, id, effect.control, tick, field.caster);
        }
        if (pull) {
          const motion = {
            kind: CombatEffectKind.Pull,
            origin: center,
            stopDistance: attraction.stopDistance,
            maxDistance: (attraction.speedMetresPerSecond * pullInterval) / combat.tickRate,
          } as const;
          for (const id of combat.enemies(center, field.radius, field.reach))
            this.#forceMotion(participants, id, motion, combat);
        }
      }
      return age < finalAge;
    });
  }
}
