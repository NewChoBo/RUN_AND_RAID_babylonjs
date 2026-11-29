import { Mesh, MeshBuilder, type Scene, type TransformNode } from '@babylonjs/core';
import type { RaidDeployableVitals } from '../../../../game/raid/combat/raid-deployables.ts';
import { raidMaterial } from '../../../../platform/babylon/raid/effects/raid-material.ts';

export function createHofTurretMeters(scene: Scene) {
  const width = 1.04;
  const border = 0.014;
  const innerWidth = width - 2 * border;
  const colors = ['#262626', '#94d748', '#ed654f', '#ffffff'].map((color) => {
    const ink = raidMaterial(scene, 'Hof turret meter ' + color, color, 1);
    ink.disableLighting = true;
    ink.backFaceCulling = false;
    return ink;
  });
  return (root: TransformNode, y: number) => {
    const health = MeshBuilder.CreatePlane('Hof turret health', { width, height: 0.12 }, scene);
    health.parent = root;
    health.position.y = y;
    health.billboardMode = Mesh.BILLBOARDMODE_ALL;
    health.material = colors[0]!;
    health.isPickable = false;

    const life = MeshBuilder.CreatePlane('Hof turret lifetime', { width, height: 0.07 }, scene);
    life.parent = health;
    life.position.y = 0.12;
    life.material = colors[0]!;
    life.isPickable = false;

    const fill = (track: Mesh, height: number) => {
      const mesh = MeshBuilder.CreatePlane(
        track.name + ' fill',
        { width: innerWidth, height: height - 2 * border },
        scene,
      );
      mesh.parent = track;
      mesh.position.z = -0.004;
      mesh.isPickable = false;
      return (ratio: number, color: number) => {
        const fraction = Math.min(1, Math.max(0, ratio));
        mesh.setEnabled(fraction > 0);
        mesh.scaling.x = fraction;
        mesh.position.x = ((fraction - 1) * innerWidth) / 2;
        mesh.material = colors[color]!;
      };
    };
    const drawHealth = fill(health, 0.12);
    const drawLife = fill(life, 0.07);
    return (vitals: RaidDeployableVitals, now: number, placed: number, allied: boolean) => {
      drawHealth(vitals.hp / vitals.maxHp, allied ? 1 : 2);
      drawLife((vitals.expiresAt - now) / (vitals.expiresAt - placed), 3);
    };
  };
}
