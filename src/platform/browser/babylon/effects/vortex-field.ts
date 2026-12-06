import {
  Color3,
  FresnelParameters,
  MeshBuilder,
  StandardMaterial,
  type Scene,
} from '@babylonjs/core';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import type { sampleVortexField } from '#presentation/combat/effects/action-effects.ts';
import { lightSpriteMaterial } from './light-sprite.ts';
import { setRangeLine } from './range-line.ts';

type VortexSample = NonNullable<ReturnType<typeof sampleVortexField>>;

export function createVortexField(
  scene: Scene,
  style: VortexSample['style'],
  rangeLineMetres: number,
) {
  const orb = MeshBuilder.CreateSphere('vortex contact orb', { diameter: 2, segments: 18 }, scene);
  const mist = MeshBuilder.CreateGround('vortex field mist', { width: 1, height: 1 }, scene);
  const outer = MeshBuilder.CreateTorus(
    'vortex attraction rim',
    { diameter: 2, thickness: 0.022, tessellation: 56 },
    scene,
  );
  const inner = outer.clone('vortex contact rim');
  const pieces = [orb, mist, outer, inner];
  const paint = (name: string, color: string) => {
    const ink = new StandardMaterial(name, scene);
    ink.disableLighting = true;
    ink.emissiveColor = Color3.FromHexString(color);
    return ink;
  };
  const orbInk = paint('vortex orb ink', '#ffffff');
  orbInk.emissiveFresnelParameters = new FresnelParameters({
    leftColor: Color3.FromHexString(style.rim),
    rightColor: Color3.FromHexString(style.core),
    power: style.rimSpread ?? 2.4,
  });
  orb.material = orbInk;
  mist.material = lightSpriteMaterial(scene, style.field, style.fieldPattern ?? 'mist', 0.35);
  outer.material = paint('vortex attraction boundary', style.outerBoundary);
  inner.material = paint('vortex contact boundary', style.innerBoundary);
  for (const mesh of pieces) mesh.isPickable = false;
  return {
    draw(
      point: CombatPoint,
      { outer: radius, inner: contact, fade, turn }: VortexSample,
      floor = 0,
    ) {
      mist.position.set(point.x, floor + 0.06, point.z);
      mist.scaling.set(2 * radius, 1, 2 * radius);
      mist.visibility = (style.fieldOpacity ?? 0.55) * fade;
      // A void turns as it pulls: its arms trail, so they read as being drawn in.
      if (style.fieldPattern === 'void') mist.rotation.y = turn;
      outer.position.set(point.x, floor + 0.07, point.z);
      outer.scaling.set(radius, 0.4, radius);
      setRangeLine(outer, radius, rangeLineMetres);
      outer.visibility = 0.34 * fade;
      inner.position.set(point.x, floor + 0.1, point.z);
      inner.scaling.set(contact, 0.65, contact);
      // The circle that hurts is the one to see: a little wider than the reach of the pull.
      setRangeLine(inner, contact, 1.5 * rangeLineMetres);
      inner.visibility = 0.82 * fade;
      const orbRadius = contact * 0.48;
      orb.position.set(point.x, floor + orbRadius, point.z);
      orb.scaling.setAll(orbRadius);
      orb.visibility = fade;
      for (const mesh of pieces) mesh.setEnabled(true);
    },
    hide() {
      for (const mesh of pieces) mesh.setEnabled(false);
    },
  };
}
