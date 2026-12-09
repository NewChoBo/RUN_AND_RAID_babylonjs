import { isAirborne } from '#game/combat/movement/air-timing.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatAction, CombatPoint, CombatTarget } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
  type MotionClips,
} from './combat-motion.ts';
import { selectFreeMovementPlayback } from './free-movement-playback.ts';

interface PlayerFrame {
  view: CombatView;
  position: CombatPoint;
  delta: CombatPoint;
  seconds: number;
  subtick: number;
  aimYaw?: number;
  action?: CombatAction;
  /** Seconds for a presentation-only turn towards the current facing. */
  turnDt?: number;
}

export function createFieldPlayerPresentation(
  hero: HeroId,
  slot: number,
  motion: MotionClips,
  targetPoint: (slot: number, target: CombatTarget) => CombatPoint | undefined,
) {
  const combat = new CombatMotion(hero);
  const heading = new CombatHeading();
  let renderedYaw: number | undefined;
  return ({ view, position, delta, seconds, subtick, aimYaw, action, turnDt }: PlayerFrame) => {
    const { tick, actions, combatants } = view;
    const combatant = combatants[slot]!;
    const frame = combat.resolve(motion, combatant, actions, { tick, subtick });
    const actionFacing = combatPoseFacing(
      combatant,
      frame,
      position,
      (target) => targetPoint(slot, target),
      action,
    );
    const front = heading.update(combatant, tick, combatant.yaw, actionFacing);
    const yaw = actionFacing ?? (frame.groundedStun ? undefined : aimYaw) ?? front;
    if (yaw === undefined || renderedYaw === undefined || !turnDt || combatant.respawn)
      renderedYaw = yaw;
    else {
      const offset = yaw - renderedYaw;
      renderedYaw += Math.atan2(Math.sin(offset), Math.cos(offset)) * (1 - Math.exp(-25 * turnDt));
    }
    const run = combat.stanceClip(motion, combatant, 'run', 'run');
    const moving = Math.hypot(delta.x, delta.z) * combatant.tickRate >= 0.05;
    // Legs run while the body touches its ground, a ledge or a crate as much as the open field:
    // the same judgement that picks a grounded or an airborne attack.
    const grounded = !isAirborne(combatant);
    const gait = moving && !frame.groundedStun && grounded ? { clip: run, seconds } : undefined;
    return {
      yaw: renderedYaw,
      run,
      playback: selectFreeMovementPlayback(frame, gait),
      swing: frame.swing,
    };
  };
}
