import { MeshBuilder, type Scene } from '@babylonjs/core';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';

export function createRaidJadeOrb(scene: Scene) {
  const orb = MeshBuilder.CreateSphere(
    'Jade lightning orb',
    { diameter: 0.31, segments: 12 },
    scene,
  );
  orb.material = effectMaterial(scene, 'Jade orb light', '#8aeaff', 1);
  orb.isPickable = false;
  orb.setEnabled(false);

  return (view: CombatView, positions: readonly CombatPoint[], subtick: number) => {
    const jade = view.runners.find((r) => r.hero === 'jade' && !r.respawn);
    orb.setEnabled(!!jade);
    if (!jade) return;
    const carrier = view.runners[jade.lastWard ?? jade.slot]!;
    const point = positions[carrier.slot]!;
    orb.position.set(point.x, 2 + combatantHeight(carrier, subtick), point.z);
  };
}
