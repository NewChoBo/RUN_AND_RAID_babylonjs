import { TransformNode, type Scene } from '@babylonjs/core';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { sampleCombatDecoy } from '#presentation/combat/effects/status/decoy.ts';
import { createCombatHealthBar } from './combat-health-bar.ts';
import { HERO_BODY_SCALE, HERO_RIG_SCALE } from './hero-appearance.ts';
import { loadHeroModel } from './hero-model.ts';
import type { WatchBattleLook } from '@run-and-raid/engine-driver-babylon/battle-lighting.ts';
import type { HeroMaterial } from './hero-hand.ts';

export type DecoyFrame = ReturnType<typeof sampleCombatDecoy>;

export function createCombatDecoy(
  scene: Scene,
  hero: HeroId,
  watchLook: WatchBattleLook,
  paint?: HeroMaterial,
) {
  const root = new TransformNode(hero + ' decoy', scene);
  const rig = new TransformNode(hero + ' decoy facing', scene);
  rig.parent = root;
  rig.scaling.setAll(HERO_BODY_SCALE * HERO_RIG_SCALE);
  const bar = createCombatHealthBar(scene, root, hero + ' decoy', 0);
  let current: Awaited<ReturnType<typeof loadHeroModel>> | undefined;
  root.setEnabled(false);
  return {
    async prepare(outfit: string | undefined, requested: () => boolean) {
      current?.model.dispose();
      current = undefined;
      try {
        const loaded = await loadHeroModel(scene, hero, rig, watchLook, outfit, paint);
        if (requested()) current = loaded;
        else loaded.model.dispose();
      } catch (error) {
        if (requested() && !scene.isDisposed)
          console.warn('Could not load decoy model', hero, error);
      }
    },
    draw(frame: DecoyFrame, barHeight: number) {
      root.setEnabled(!!frame && !!current);
      if (!frame || !current) return;
      const { point, facing, poseSeconds, hp, maxHp, ally } = frame;
      root.position.set(point.x, 0, point.z);
      rig.rotation.y = facing;
      current.motion?.idle(poseSeconds);
      bar.mesh.position.y = barHeight;
      bar.draw(
        {
          hp,
          max: maxHp,
          total: hp,
          barrier: 0,
          invulnerable: false,
          reducedDamage: false,
          guarding: false,
          resting: false,
        },
        ally,
      );
    },
  };
}
