import { distance } from '../raid-rules.ts';
import { RaidEffectKind } from './raid-effect-kind.ts';
import { raidGroundPointAfter } from '../movement/runner-motion.ts';
import type { RaidPoint, Skill } from '../raid-view.ts';
import type { HeroCombat } from '../../heroes/hero-definition.ts';
import type { FieldPulse, HitRule } from '../../combat/attack-rule.ts';
import { applyCrowdControl } from './raid-control.ts';

interface PlacedField {
  caster: number;
  started: number;
  origin: RaidPoint;
  radius: number;
  pulse: FieldPulse;
  skill: Skill;
}
/** The road moves under the runners. Each pulse samples its original tile and the current occupants. */
export class RaidFields {
  #active: PlacedField[] = [];
  readonly #groundPointAfter: typeof raidGroundPointAfter;
  constructor(groundPointAfter = raidGroundPointAfter) {
    this.#groundPointAfter = groundPointAfter;
  }
  place(
    caster: number,
    skill: Skill,
    started: number,
    point: RaidPoint,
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
  step(tick: number, participants: readonly HeroCombat[]) {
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
              distance(ally, center) <= field.radius
            )
              combat.heal(ally.slot, combat.stats.power * effect.powerScale);
          }
        } else if (effect.kind === 'damageEnemies') {
          const hit: HitRule = {
            ...effect.hit,
            recurring: count > 1 || undefined,
            ...(effect.pullToCenter && {
              forcedMotion: { kind: RaidEffectKind.Pull, origin: center },
            }),
          };
          for (const id of combat.damageTargets(center, field.radius))
            combat.strike(id, hit, field.skill);
        } else {
          for (const id of combat.enemies(center, field.radius)) {
            if (id !== 'wagon' && !participants[id]!.controlImmune())
              applyCrowdControl(participants[id]!.self, effect.control, tick, field.caster);
          }
        }
      }
      return age < finalAge;
    });
  }
}
