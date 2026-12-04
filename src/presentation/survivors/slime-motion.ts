import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { secondsToTicks } from '#game/session/tick-time.ts';
import { slime, slimeAttack } from '#game/survivors/slime.ts';
import type { MotionClips } from '../actors/combat-motion.ts';

// GreenBlob reaches maximum forward extension on frame seven of Bite_Front.
const biteContactSeconds = 7 / 30;

export function slimeMotion(
  motion: MotionClips,
  view: Pick<CombatView, 'actions' | 'healthChanges' | 'tick'>,
  enemy: CombatantView,
  subtick: number,
) {
  const { slot, tickRate, respawn, steeringStrength } = enemy;
  const clock = view.tick + subtick;
  if (respawn) {
    const seconds = (secondsToTicks(slime.respawnSeconds, tickRate) - respawn + subtick) / tickRate;
    return seconds < motion.duration('Death') ? { clip: 'Death', seconds } : undefined;
  }
  const attack = slimeAttack(view, slot);
  const release = attack?.releaseTick ?? -Infinity;
  const charge =
    attack && clock < release
      ? Math.max(0, (clock - attack.tick) / (release - attack.tick))
      : undefined;
  const bite =
    charge === undefined
      ? biteContactSeconds + (clock - release) / tickRate
      : charge * biteContactSeconds;
  if (bite < motion.duration('Bite_Front')) return { clip: 'Bite_Front', seconds: bite, charge };
  let hitTick = -Infinity;
  for (const hit of view.healthChanges) {
    if (hit.target === slot && hit.amount < 0) hitTick = Math.max(hitTick, hit.tick);
  }
  const hitSeconds = (clock - hitTick) / tickRate;
  if (hitSeconds < motion.duration('HitRecieve'))
    return { clip: 'HitRecieve', seconds: hitSeconds };
  return { clip: steeringStrength ? 'Walk' : 'Idle', seconds: clock / tickRate, loop: true };
}
