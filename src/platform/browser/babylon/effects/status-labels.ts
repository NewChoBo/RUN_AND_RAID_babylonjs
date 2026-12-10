import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  type Scene,
} from '@babylonjs/core';
import type { CombatPoint } from '#game/combat/combat-state.ts';

type StatusLabel = Readonly<{ text: string; color: string }>;

export function createStatusLabels(scene: Scene) {
  const size = { width: 512, height: 256 };
  const height = 1.52;
  const plane = MeshBuilder.CreatePlane(
    'runner status names',
    { width: 2 * height, height },
    scene,
  );
  plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
  plane.isPickable = false;
  const texture = new DynamicTexture(plane.name, size, scene, false);
  texture.hasAlpha = true;
  // A dynamic texture is not ready until its first upload, and the stage waits for it while the
  // match loads. Upload the blank canvas now.
  texture.update();
  const ink = new StandardMaterial(plane.name, scene);
  ink.disableLighting = true;
  ink.disableDepthWrite = true;
  ink.backFaceCulling = false;
  ink.diffuseColor = Color3.Black();
  ink.diffuseTexture = ink.emissiveTexture = texture;
  ink.useAlphaFromDiffuseTexture = true;
  ink.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  plane.material = ink;
  let previous = '';
  return {
    draw(point: CombatPoint, baseline: number, labels: readonly StatusLabel[]) {
      const value = labels.map(({ text }) => text).join('\n');
      if (value !== previous) {
        previous = value;
        const ctx = texture.getContext();
        ctx.clearRect(0, 0, size.width, size.height);
        ctx.font = '700 38px sans-serif';
        ctx.lineWidth = 8;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#211d26';
        for (let i = 0; i < labels.length; i += 2) {
          const row = labels.slice(i, i + 2);
          const gap = 26;
          const width = row.reduce((sum, label) => sum + ctx.measureText(label.text).width, 0);
          let x = (size.width - width - gap * (row.length - 1)) / 2;
          const y = size.height - 12 - (i / 2) * 48;
          for (const label of row) {
            ctx.fillStyle = label.color;
            ctx.strokeText(label.text, x, y);
            ctx.fillText(label.text, x, y);
            x += ctx.measureText(label.text).width + gap;
          }
        }
        texture.update();
      }
      plane.position.set(point.x, baseline + height / 2, point.z);
      plane.setEnabled(true);
    },
    hide() {
      plane.setEnabled(false);
    },
  };
}
