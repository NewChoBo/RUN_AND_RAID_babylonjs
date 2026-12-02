import type { CombatView } from '#game/combat/combat-match.ts';
import type { Scene } from '@babylonjs/core';
import { heroKit } from '#game/heroes/hero-id.ts';
import type { CombatantView, Team } from '#game/combat/combat-state.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { createDrizzHand } from './drizz-hand.ts';
import { createDrizzMist } from './drizz-mist.ts';
import {
  currentActorPosition,
  type FxActorPosition,
} from '../../../../../../presentation/combat/effect-space.ts';

export function createDrizzGrasp(
  scene: Scene,
  actorPosition: FxActorPosition = currentActorPosition,
) {
  const hands: ReturnType<typeof createDrizzHand>[] = [];
  const mist = createDrizzMist(scene, 'Drizz grasp mist');
  return (
    view: CombatView,
    subtick: number,
    team: Team,
    reducedMotion: boolean,
    roadTick: number,
  ) => {
    let used = 0;
    const stopped = roadTick < view.tick + subtick;
    const age = view.tick + subtick;
    const visible = (r: CombatantView) =>
      !r.respawn && r.hp > 0 && (r.team === team || (r.heroView.concealedUntil ?? 0) <= view.tick);
    for (const r of view.runners) {
      if (!visible(r)) continue;
      const dash = r.dash;
      if (dash?.skill === 3 && heroKit(r.hero) === 'drizz' && !reducedMotion) {
        const target = typeof dash.target === 'number' ? view.runners[dash.target] : undefined;
        if (!target || visible(target)) {
          const p = actorPosition(r, subtick, stopped);
          const yaw = Math.atan2(dash.to.x - dash.from.x, dash.to.z - dash.from.z);
          mist.draw(
            p.x + 0.48 * Math.sin(yaw),
            1 + combatantHeight(r, subtick),
            p.z + 0.48 * Math.cos(yaw),
            yaw,
            0.6 + (dash.elapsed + subtick) * 0.32,
            age,
            Math.max(0, Math.min(1, dash.ticks - dash.elapsed - subtick)),
          );
        }
      }
      const grip = r.displacement;
      const caster = grip && view.runners[grip.from];
      if (!grip || !caster || heroKit(caster.hero) !== 'drizz' || !visible(caster)) continue;
      const remaining = grip.remaining - subtick;
      if (remaining <= 0) continue;
      // The flight renderer owns the hand and its trail on the contact tick.
      if (view.endedProjectiles.some((shot) => shot.caster === caster.slot && shot.skill === 0))
        continue;
      const from = actorPosition(caster, subtick, stopped);
      const to = actorPosition(r, subtick, stopped);
      const yaw = Math.atan2(to.x - from.x, to.z - from.z);
      const x = to.x - 0.2 * Math.sin(yaw);
      const z = to.z - 0.2 * Math.cos(yaw);
      const height = 1 + combatantHeight(r, subtick);
      const hand = (hands[used++] ??= createDrizzHand(scene, 'Drizz grasping hand'));
      const fade = Math.min(1, remaining);
      if (hand.draw(caster.hero, x, z, yaw, height, fade) && !reducedMotion)
        mist.draw(x, height, z, yaw, Math.hypot(x - from.x, z - from.z), age, fade);
    }
    for (let i = used; i < hands.length; i++) hands[i]!.hide();
    mist.end();
  };
}
