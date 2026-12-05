import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { monsterAttack } from '#game/monsters/monster-steering.ts';
import type { MonsterClips } from '#content/monsters/monster-models.ts';
import type { MotionClips } from './combat-motion.ts';

/** GreenBlob's clips: it reaches furthest on frame seven of Bite_Front. */
const slimeClips: MonsterClips = {
  walk: 'Walk',
  idle: 'Idle',
  bite: 'Bite_Front',
  hit: 'HitRecieve',
  death: 'Death',
  biteContactSeconds: 7 / 30,
};

/** The slime's clip for this frame. `respawnTicks` is how long the mode keeps a fallen slime away. */
export function slimeMotion(
  motion: MotionClips,
  view: Pick<CombatView, 'actions' | 'healthChanges' | 'tick'>,
  enemy: CombatantView,
  subtick: number,
  respawnTicks: number,
) {
  return monsterMotion(slimeClips, motion, view, enemy, subtick, respawnTicks);
}

/**
 * A monster's clip for this frame: its fall while down, its bite while it winds up and lands, a
 * flinch after a hit, otherwise walking or standing. `respawnTicks` is how long the mode keeps a
 * fallen monster down; the fall plays from when it went down.
 */
export function monsterMotion(
  names: MonsterClips,
  motion: MotionClips,
  view: Pick<CombatView, 'actions' | 'healthChanges' | 'tick'>,
  enemy: CombatantView,
  subtick: number,
  respawnTicks: number,
) {
  const { biteContactSeconds } = names;
  const { slot, tickRate, respawn, steeringStrength } = enemy;
  const clock = view.tick + subtick;
  if (respawn) {
    const seconds = (respawnTicks - respawn + subtick) / tickRate;
    return seconds < motion.duration(names.death) ? { clip: names.death, seconds } : undefined;
  }
  const attack = monsterAttack(view, slot);
  const release = attack?.releaseTick ?? -Infinity;
  const charge =
    attack && clock < release
      ? Math.max(0, (clock - attack.tick) / (release - attack.tick))
      : undefined;
  const bite =
    charge === undefined
      ? biteContactSeconds + (clock - release) / tickRate
      : charge * biteContactSeconds;
  if (bite < motion.duration(names.bite)) return { clip: names.bite, seconds: bite, charge };
  let hitTick = -Infinity;
  for (const hit of view.healthChanges) {
    if (hit.target === slot && hit.amount < 0) hitTick = Math.max(hitTick, hit.tick);
  }
  const hitSeconds = (clock - hitTick) / tickRate;
  if (hitSeconds < motion.duration(names.hit)) return { clip: names.hit, seconds: hitSeconds };
  return {
    clip: steeringStrength ? names.walk : names.idle,
    seconds: clock / tickRate,
    loop: true,
  };
}
