import { Quaternion, Vector3, type Mesh, type Scene, type StandardMaterial } from '@babylonjs/core';
import { createFlightLights } from './flight-lights.ts';
import { createArrow } from './arrow.ts';
import { fadeOut } from '@run-and-raid/engine-core/runtime/envelope.ts';

export function createDescendingArrows(
  scene: Scene,
  ink: StandardMaterial,
  glow: StandardMaterial,
  { name = 'descending arrow', wakeSamples = 3 } = {},
) {
  const down = Vector3.Down();
  const vector = new Vector3();
  const wake = createFlightLights(scene, name + ' wake');
  const arrows: Mesh[] = [];
  let source: Mesh | undefined;
  let count = 0;
  return {
    draw(
      age: number,
      from: Vector3,
      end: Vector3,
      { flight, linger }: { flight: number; linger: number },
      reducedMotion = false,
      impact = end,
      floor = 0,
    ) {
      const planted = age - flight;
      if (age < 0 || planted >= linger) return;
      source ??= createArrow(scene);
      const arrow = (arrows[count++] ??= source.clone(name));
      arrow.setEnabled(true);
      arrow.material = ink;
      const progress = Math.min(1, age / flight);
      Vector3.LerpToRef(from, end, progress, arrow.position);
      arrow.visibility = planted < 0 ? 1 : fadeOut(planted / linger);
      impact.subtractToRef(from, vector);
      Quaternion.FromUnitVectorsToRef(
        down,
        vector.normalize(),
        (arrow.rotationQuaternion ??= Quaternion.Identity()),
      );
      if (reducedMotion) return;
      if (planted < 0) {
        for (let i = 1; i <= wakeSamples; i++) {
          if (progress < i * 0.16) break;
          Vector3.LerpToRef(from, end, progress - i * 0.16, vector);
          wake.draw(vector.x, vector.y, vector.z, 0.55 - i * 0.08, 0.65 / i, glow);
        }
      } else if (planted < 5) {
        wake.draw(end.x, floor + 0.22, end.z, 0.85 + planted * 0.13, 0.8 * (1 - planted / 5), glow);
      }
    },
    end() {
      for (let i = count; i < arrows.length; i++) arrows[i]!.setEnabled(false);
      count = 0;
      wake.end();
    },
  };
}
