import {
  Color3,
  Constants,
  FresnelParameters,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  type Scene,
} from '@babylonjs/core';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import { brushMaskTexture } from '../../brush-mask.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { sampleHammerImpact } from '#presentation/combat/effects/burst-light.ts';
import { lightSpriteMaterial } from '../../light-sprite.ts';

const style = hammerFx.skills.r.hammerImpact;

export function createHammerImpact(scene: Scene, ringRoughness: number) {
  const gold = Color3.FromHexString(style.shellColor);
  const ink = new StandardMaterial('Hammer impact shell ink', scene);
  ink.disableLighting = true;
  ink.disableDepthWrite = true;
  ink.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  ink.alphaMode = Constants.ALPHA_ADD;
  ink.emissiveColor = Color3.White();
  ink.emissiveFresnelParameters = new FresnelParameters({
    leftColor: gold,
    rightColor: gold.scale(0.38),
    power: 2,
  });
  const ringInk = new StandardMaterial('Hammer impact ring ink', scene);
  ringInk.disableLighting = true;
  ringInk.disableDepthWrite = true;
  ringInk.emissiveColor = Color3.FromHexString(style.ringColor);
  ringInk.opacityTexture = brushMaskTexture(scene, ringRoughness);
  const shell = MeshBuilder.CreateSphere(
    'Hammer impact shell',
    { diameter: 2, segments: 24 },
    scene,
  );
  const flash = MeshBuilder.CreatePlane('Hammer impact flash', { size: 1 }, scene);
  flash.billboardMode = Mesh.BILLBOARDMODE_ALL;
  flash.material = lightSpriteMaterial(scene, style.flashColor, 'haze');
  shell.material = ink;
  const ring = MeshBuilder.CreateTorus(
    'Hammer impact outer ring',
    { diameter: 2, thickness: 0.05, tessellation: 48 },
    scene,
  );
  ring.material = ringInk;
  const inner = ring.clone('Hammer impact inner ring');
  const bands = style.shellBands.map(() => ring.clone('Hammer impact shell band'));
  const meshes = [shell, flash, ring, inner, ...bands];
  for (const mesh of meshes) mesh.isPickable = false;

  function hide() {
    for (const mesh of meshes) mesh.setEnabled(false);
  }

  return {
    hide,
    draw(center: Vec3, frame: ReturnType<typeof sampleHammerImpact>, floor = 0) {
      if (!frame) return hide();
      shell.position.set(center.x, center.y, center.z);
      shell.scaling.setAll(frame.shellRadius);
      shell.visibility = frame.shellOpacity;
      shell.setEnabled(frame.shellOpacity > 0);
      flash.position.copyFrom(shell.position);
      flash.scaling.setAll(frame.shellRadius * 2.45);
      flash.visibility = frame.flashOpacity;
      flash.setEnabled(frame.flashOpacity > 0);
      for (const [index, band] of style.shellBands.entries()) {
        const mesh = bands[index]!;
        mesh.position.set(center.x, center.y + band.lift * frame.shellRadius, center.z);
        mesh.scaling.setAll(frame.shellRadius * band.scale);
        mesh.rotation.set(band.pitch, frame.turn, band.roll);
        mesh.visibility = frame.shellOpacity;
        mesh.setEnabled(frame.shellOpacity > 0);
      }
      ring.position.set(center.x, floor + 0.1, center.z);
      ring.scaling.set(frame.radius, 0.8, frame.radius);
      ring.visibility = frame.groundOpacity;
      ring.setEnabled(true);
      inner.position.set(center.x, floor + 0.13, center.z);
      inner.scaling.set(frame.innerRadius, 0.8, frame.innerRadius);
      inner.visibility = frame.innerOpacity;
      inner.setEnabled(true);
    },
  };
}
