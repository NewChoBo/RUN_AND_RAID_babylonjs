import { Vector3, type TransformNode } from '@babylonjs/core';
import type { LoadedBabylonModel } from '@run-and-raid/engine-driver-babylon/models.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { trailBrushRoughness } from '#presentation/combat/effects/motion/sword-stroke.ts';
import {
  hasWeaponTrail,
  type WeaponSwing,
} from '#presentation/combat/effects/motion/weapon-trail.ts';
import { createHammerSpinTrail } from './heroes/hammer/hammer-spin.ts';
import { createUnboundBlade } from './heroes/rildin/unbound-blade.ts';
import { devicePreferences } from '../../device/preferences.ts';

/**
 * What a hero's own weapon still shows from Babylon alone: Hammer's whirlwind and Rildin's
 * unbound blade. The ordinary trail of a swung weapon is a trail draw of the frame
 * (`#presentation/combat/effects/motion/weapon-trail.ts`); these follow the weapon edge the
 * driver measured on the shown model (`ModelReport.edges`).
 */
export function createHeldWeapon(hero: HeroId, model: LoadedBabylonModel) {
  const profile = heroFx(hero);
  const style = profile?.weaponTrail;
  const edges = model.report.edges;
  /** The last weapon of the style the model has, posed by its bone. */
  let weapon: { node: TransformNode; inner: Vector3; tip: Vector3 } | undefined;
  for (const bone of style?.bones ?? []) {
    const edge = edges?.[bone];
    const node = edge && model.container.transformNodes.find(({ name }) => name === bone);
    if (edge && node) {
      const { inner, tip } = edge;
      weapon = {
        node,
        inner: new Vector3(inner.x, inner.y, inner.z),
        tip: new Vector3(tip.x, tip.y, tip.z),
      };
    }
  }
  const spinWeapon = style?.spinSkill === undefined ? undefined : weapon;
  const unboundWeapon = profile?.unboundBlade ? weapon : undefined;
  const scene = model.scene;
  const previousOrigin = Vector3.Zero();
  const spinTip = Vector3.Zero();
  // Made with the hero, so the stage compiles it while the match loads.
  const spinTrail = spinWeapon && createHammerSpinTrail(scene, trailBrushRoughness(hero));
  let unboundBlade: ReturnType<typeof createUnboundBlade> | undefined;
  return {
    /** Whether the frame draws this weapon's trail, so effects it replaces stay off. */
    hasBladeTrail: hasWeaponTrail(hero, edges),
    hide() {
      unboundBlade?.draw(false, 0);
      spinTrail?.hide();
    },
    dispose() {
      spinTrail?.dispose();
      unboundBlade?.dispose();
    },
    draw(cue: WeaponSwing | undefined, now: number, origin: Vector3, empowered = false) {
      if (empowered && unboundWeapon)
        unboundBlade ??= createUnboundBlade(
          unboundWeapon.node,
          unboundWeapon.inner,
          unboundWeapon.tip,
        );
      // The empowered blade shows what the hero can do; only the trails can be turned off.
      unboundBlade?.draw(empowered, now);
      if (
        !spinTrail ||
        !spinWeapon ||
        !devicePreferences.get().weaponTrails ||
        !cue ||
        !('remaining' in cue) ||
        cue.skill !== style?.spinSkill
      ) {
        spinTrail?.hide();
        return;
      }
      // A knockback or pull can instantly move the combatant between two samples.
      if (Vector3.DistanceSquared(previousOrigin, origin) > 1) spinTrail.hide();
      previousOrigin.copyFrom(origin);
      Vector3.TransformCoordinatesToRef(
        spinWeapon.tip,
        spinWeapon.node.computeWorldMatrix(true),
        spinTip,
      );
      spinTrail.draw(cue, now, origin, spinTip);
    },
  };
}
