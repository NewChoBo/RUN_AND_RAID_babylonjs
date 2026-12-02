import { MeshBuilder, type Scene } from '@babylonjs/core';
import { raidRunnerHeight } from '#game/raid/movement/runner-motion.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import { raidMaterial } from '../../../../platform/babylon/raid/effects/raid-material.ts';

export function createRaidJadeOrb(scene: Scene) {
  const orb = MeshBuilder.CreateSphere(
    'Jade lightning orb',
    { diameter: 0.31, segments: 12 },
    scene,
  );
  orb.material = raidMaterial(scene, 'Jade orb light', '#8aeaff', 1);
  orb.isPickable = false;
  orb.setEnabled(false);

  return (view: CombatView, positions: readonly CombatPoint[], subtick: number) => {
    const jade = view.runners.find((r) => r.hero === 'jade' && !r.respawn);
    orb.setEnabled(!!jade);
    if (!jade) return;
    const carrier = view.runners[jade.lastWard ?? jade.slot]!;
    const point = positions[carrier.slot]!;
    orb.position.set(point.x, 2 + raidRunnerHeight(carrier, subtick), point.z);
  };
}
