import type { ForcedMotion } from '../attack-rule.ts';
import type { Combatant, CombatantView, CombatPoint } from '../combat-state.ts';
import { combatAirMovementAt, combatantHeight, combatJumpApexMetres } from '../combatant-height.ts';
import { displaceCombatant } from './displacement.ts';
import { CombatEffectKind } from '../effect-kind.ts';

/** Keep the height and downward momentum of an interrupted airborne skill. */
export function fallFromSkill(r: Combatant) {
  const height = combatantHeight(r);
  if (height > 0)
    combatAirMovementAt(r.tickRate).startFall(
      r,
      height,
      Math.min(0, combatantHeight(r, 1) - height),
    );
}

export function interruptTravel(r: Combatant, cancelLeap: boolean) {
  if (r.dash?.aerialVolley || (cancelLeap && r.leap)) fallFromSkill(r);
  r.dash = null;
  if (cancelLeap) r.leap = null;
}

/** Launch, push or pull a body. `rest` is where the ground lets a moved body stop. */
export function applyForcedMotion(
  r: Combatant,
  attacker: CombatantView,
  motion: ForcedMotion,
  rest: (point: CombatPoint) => CombatPoint,
) {
  if (r.trainingDummy) return;
  if (motion.kind === CombatEffectKind.KnockUp) {
    const height = combatantHeight(r);
    const { speed, ticks } = combatAirMovementAt(r.tickRate).launch(
      height,
      motion.apexMetres ?? combatJumpApexMetres,
    );
    r.launchFromHeight = height;
    r.launchSpeed = speed;
    r.dash = r.leap = null;
    r.air = null;
    r.jumping = r.launchDuration = ticks;
    return;
  }
  interruptTravel(r, true);
  const origin = motion.origin ?? attacker;
  const dx = r.x - origin.x;
  const dz = r.z - origin.z;
  const separation = Math.hypot(dx, dz);
  const reach =
    motion.kind === CombatEffectKind.Push
      ? separation + (motion.distance ?? 2.5)
      : Math.min(
          separation,
          Math.max(motion.stopDistance ?? 1, separation - (motion.maxDistance ?? Infinity)),
        );
  displaceCombatant(
    r,
    rest({
      x: origin.x + (separation ? dx / separation : 0) * reach,
      z: origin.z + (separation ? dz / separation : 1) * reach,
    }),
    attacker.slot,
  );
}
