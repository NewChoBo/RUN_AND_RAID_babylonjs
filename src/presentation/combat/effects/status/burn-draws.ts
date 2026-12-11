import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { CombatEffectScene } from '../combat-effect-draws.ts';
import { lightSprite } from '../draw-kit.ts';
import { flameSprites } from '../flame-sprites.ts';
import { sampleBurnFlames } from './burn-flames.ts';

/** Where a burn stands on a target whose body the mode does not give. */
const objectiveFloor = 1.4;

/**
 * Burns: the ember glow and the tongues of fire that circle whatever burns, a combatant or a
 * target such as the wagon, and the flash that marks it when it catches.
 */
export function burnDraws(scene: CombatEffectScene): Draw[] {
  const { view, subtick, positions, reducedMotion } = scene;
  const draws: Draw[] = [];
  const now = view.tick + subtick;
  const groundTick = scene.groundTick ?? now;
  for (const caster of view.combatants)
    for (const burn of caster.afflictions) {
      if (burn.element !== 'fire') continue;
      const target = typeof burn.target === 'number' ? view.combatants[burn.target] : undefined;
      if (target?.respawn) continue;
      const center = target
        ? (positions[target.slot] ?? target)
        : scene.objectiveContact?.(burn.target, caster, groundTick);
      if (!center) continue;
      const objective = target ? undefined : scene.objectiveBody?.(burn.target);
      const floor = target ? scene.height(target.slot) : (objective?.floor ?? objectiveFloor);
      const body = target ? scene.bodyScale?.(target.slot) : objective?.scale;
      const sample = sampleBurnFlames(
        caster.hero,
        (now - burn.started) / caster.tickRate,
        reducedMotion,
        body,
      );
      if (!sample) continue;
      const { ignition, ember } = sample;
      const heart = { x: center.x, y: floor + ember.height, z: center.z };
      draws.push(...lightSprite(heart, ember.diameter, ember.opacity, ember));
      if (ignition) draws.push(...lightSprite(heart, ignition.width, ignition.opacity, ignition));
      for (const flame of sample.flames)
        draws.push(
          ...flameSprites(
            { x: center.x + flame.x, y: floor + flame.y, z: center.z + flame.z },
            flame.width,
            flame.height,
            flame.opacity,
            flame.rotation,
          ),
        );
    }
  return draws;
}
