import { isAirborne } from '#game/combat/movement/air-timing.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatAction, CombatTarget } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import {
  CombatHeading,
  CombatMotion,
  combatPoseFacing,
  type MotionClips,
} from '../actors/combat-motion.ts';
import { selectFreeMovementPlayback } from '../actors/free-movement-playback.ts';

interface PlayerFrame {
  view: CombatView;
  position: SurvivalPosition;
  delta: SurvivalPosition;
  seconds: number;
  subtick: number;
  aimYaw?: number;
  action?: CombatAction;
}

export function createSurvivalPlayerPresentation(
  hero: HeroId,
  slot: number,
  motion: MotionClips,
  targetPoint: (slot: number, target: CombatTarget) => SurvivalPosition | undefined,
) {
  const combat = new CombatMotion(hero);
  const heading = new CombatHeading();
  return ({ view, position, delta, seconds, subtick, aimYaw, action }: PlayerFrame) => {
    const { tick, actions, runners } = view;
    const runner = runners[slot]!;
    const frame = combat.resolve(motion, runner, actions, { tick, subtick });
    const actionFacing = combatPoseFacing(
      runner,
      frame,
      position,
      (target) => targetPoint(slot, target),
      action,
    );
    const front = heading.update(runner, tick, runner.yaw, actionFacing);
    const yaw = actionFacing ?? (frame.groundedStun ? undefined : aimYaw) ?? front;
    const run = combat.stanceClip(motion, runner, 'run', 'run');
    const moving = Math.hypot(delta.x, delta.z) * runner.tickRate >= 0.05;
    // Legs run while the body touches its ground, a ledge or a crate as much as the open field:
    // the same judgement that picks a grounded or an airborne attack.
    const grounded = !isAirborne(runner);
    const gait = moving && !frame.groundedStun && grounded ? { clip: run, seconds } : undefined;
    return { yaw, run, playback: selectFreeMovementPlayback(frame, gait), swing: frame.swing };
  };
}
