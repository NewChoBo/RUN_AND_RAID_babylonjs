import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import type { MotionClips } from '../actors/combat-motion.ts';
import { secondsToTicks } from '#game/session/tick-time.ts';
import { slimeEncounter } from '#game/survivors/slime-encounter.ts';
import { slimeMotion } from '../actors/slime-motion.ts';
import { healthMeter } from '../combat/hud/health-display.ts';

export function survivalTargetHit(view: Pick<CombatView, 'tick' | 'healthChanges'>, slot: number) {
  return view.healthChanges.some(
    (hit) => hit.target === slot && hit.amount < 0 && view.tick - hit.tick < 6,
  );
}

export function survivalSlimeFrame(
  view: Pick<CombatView, 'tick' | 'actions' | 'healthChanges'>,
  combatant: CombatantView,
  clips: MotionClips,
  point: SurvivalPosition,
  subtick: number,
  reducedMotion: boolean,
  respawnTicks = secondsToTicks(slimeEncounter.respawnSeconds, combatant.tickRate),
) {
  const pose = slimeMotion(clips, view, combatant, subtick, respawnTicks);
  return {
    position: { x: point.x, y: feetHeight(combatant, subtick), z: point.z },
    yaw: combatant.respawn ? undefined : combatant.yaw,
    vitals: healthMeter(combatant, view.tick),
    playback: pose && {
      clip: pose.clip,
      seconds: pose.loop && reducedMotion ? 0 : pose.seconds,
      loop: pose.loop,
    },
    tellOpacity: pose?.charge === undefined ? undefined : 0.42 + pose.charge * 0.58,
  };
}
