import { attackTiming } from '#content/combat/attack-timing.ts';
import type { CombatAction, CombatAim, CombatPoint, CombatantView } from './combat-state.ts';

function actionFacingTicks(a: CombatAction) {
  if (a.recoveryUntil !== undefined) return a.recoveryUntil - a.tick;
  if (
    a.attackKind === 'lockedProjectile' &&
    a.trackedTarget !== undefined &&
    a.releaseTick !== undefined
  )
    return Math.max(24, a.releaseTick - a.tick + 1);
  if (a.hero === 'kaiken' && (a.skill === 0 || a.skill === 1))
    return attackTiming.kaiken.swordEnd[a.skill];
  return a.skill === 'basic' ? 10 : a.skill === 3 ? 24 : 16;
}

// A new accepted action takes over the facing as well as the animation.
export function activeCombatAction(actions: readonly CombatAction[], slot: number, tick: number) {
  for (let index = actions.length - 1; index >= 0; index--) {
    const cue = actions[index]!;
    if (cue.slot !== slot || cue.tick > tick) continue;
    if (tick < (cue.cancelledAt ?? Infinity) && tick - cue.tick < actionFacingTicks(cue))
      return cue;
    return;
  }
}

export function pointFacing(from: Readonly<CombatPoint>, to: Readonly<CombatPoint>) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : undefined;
}

/** Targeted casts preview the selected body. Empty ground supplies no target for a ward or bolt. */
export function combatAimFacing(aim: CombatAim) {
  if (!aim.point || aim.kind === 'pulse' || aim.status === 'unavailable') return;
  if ((aim.kind === 'target' || aim.kind === 'ward') && aim.target === undefined) return;
  return pointFacing(aim.origin, aim.point);
}

export function combatActionFacing(r: CombatantView, active?: CombatAction) {
  const motion = r.leap ?? r.dash;
  return (
    r.dash?.facing ??
    (motion && pointFacing(motion.from, motion.to)) ??
    active?.facing ??
    (active && pointFacing(active.from, active.to))
  );
}
