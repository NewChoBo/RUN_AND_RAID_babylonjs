import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import type { MotionClips } from '../actors/combat-motion.ts';
import { secondsToTicks } from '#game/session/tick-time.ts';
import { slimeEncounter } from '#game/survivors/slime-encounter.ts';
import { slimeMotion } from '../actors/slime-motion.ts';
import { healthMeter } from '../combat/health-display.ts';

export function survivalTargetHit(view: Pick<CombatView, 'tick' | 'healthChanges'>, slot: number) {
  return view.healthChanges.some(
    (hit) => hit.target === slot && hit.amount < 0 && view.tick - hit.tick < 6,
  );
}

export function survivalSlimeFrame(
  view: Pick<CombatView, 'tick' | 'actions' | 'healthChanges'>,
  runner: CombatantView,
  clips: MotionClips,
  point: SurvivalPosition,
  subtick: number,
  reducedMotion: boolean,
) {
  const pose = slimeMotion(
    clips,
    view,
    runner,
    subtick,
    secondsToTicks(slimeEncounter.respawnSeconds, runner.tickRate),
  );
  return {
    position: { x: point.x, y: combatantHeight(runner, subtick), z: point.z },
    yaw: runner.respawn ? undefined : runner.yaw,
    vitals: healthMeter(runner, view.tick),
    playback: pose && {
      clip: pose.clip,
      seconds: pose.loop && reducedMotion ? 0 : pose.seconds,
      loop: pose.loop,
    },
    tellOpacity: pose?.charge === undefined ? undefined : 0.42 + pose.charge * 0.58,
  };
}
