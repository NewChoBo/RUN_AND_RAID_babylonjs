import type { Scene, TransformNode } from '@babylonjs/core';
import type { CombatVitals } from '#presentation/combat/hud/health-display.ts';
import { healthMeterPainter } from '#presentation/combat/hud/health-meter.ts';
import { createBarQuad } from '@run-and-raid/engine-driver-babylon/bar-quad.ts';

export const combatHealthBarSize = { width: 1.48, height: 0.22 };

export function createCombatHealthBar(
  scene: Scene,
  parent: TransformNode,
  name: string,
  y: number,
  size = combatHealthBarSize,
) {
  const { mesh, texture, context, width, height } = createBarQuad(scene, name, size);
  mesh.parent = parent;
  mesh.position.y = y;
  const paint = healthMeterPainter(context, width, height);

  return {
    mesh,
    draw(vitals: CombatVitals, ally: boolean) {
      mesh.setEnabled(vitals.hp > 0);
      if (vitals.hp > 0 && paint(vitals, ally)) texture.update();
    },
  };
}
