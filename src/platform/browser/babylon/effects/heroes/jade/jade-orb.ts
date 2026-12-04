import { MeshBuilder, type Mesh, type Scene } from '@babylonjs/core';
import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';

/** The orb of the hero whose effect profile has one, above that hero or the ally it warded last. */
export function createJadeOrb(scene: Scene) {
  let orb: Mesh | undefined;

  return (view: CombatView, positions: readonly CombatPoint[], subtick: number) => {
    const jade = view.runners.find((r) => heroFx(r.hero)?.wardOrb && !r.respawn);
    const style = jade && heroFx(jade.hero)?.wardOrb;
    if (!jade || !style) {
      orb?.setEnabled(false);
      return;
    }
    if (!orb) {
      orb = MeshBuilder.CreateSphere(
        'Jade lightning orb',
        { diameter: style.diameter, segments: 12 },
        scene,
      );
      orb.material = effectMaterial(scene, 'Jade orb light', style.color, 1);
      orb.isPickable = false;
    }
    orb.setEnabled(true);
    const carrier = view.runners[jade.lastWard ?? jade.slot]!;
    const point = positions[carrier.slot]!;
    orb.position.set(point.x, style.height + combatantHeight(carrier, subtick), point.z);
  };
}
