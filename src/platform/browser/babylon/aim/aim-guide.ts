import { Color3, MeshBuilder, StandardMaterial, Vector3, type Scene } from '@babylonjs/core';
import type { CombatAim } from '#game/combat/combat-state.ts';
import { aimGuideStyle, bindAimPolylines } from '#presentation/combat/aim-guide.ts';
import { createFlightGuide } from './flight-guide.ts';

export function createAimGuide(scene: Scene) {
  const ink = new StandardMaterial('aim indicator ink', scene);
  ink.disableLighting = true;
  ink.backFaceCulling = false;
  ink.alpha = 0.86;
  const footprint = MeshBuilder.CreateTorus(
    'skill footprint',
    { diameter: 2, thickness: 0.065, tessellation: 64 },
    scene,
  );
  footprint.material = ink;
  const arrival = footprint.clone('skill arrival point');
  arrival.material = ink;
  arrival.scaling.setAll(0.42);
  const drawFlight = createFlightGuide(scene, ink);
  const fill = ink.clone('skill area wash')!;
  fill.alpha = 0.18;
  fill.disableDepthWrite = true;
  const disc = MeshBuilder.CreateDisc('skill ground area', { radius: 1, tessellation: 64 }, scene);
  disc.material = fill;
  disc.rotation.x = Math.PI / 2;
  disc.isPickable = false;
  const points = Array.from({ length: 97 }, (_, i) => {
    const angle = (2 * Math.PI * i) / 96;
    return new Vector3(Math.sin(angle), 0, Math.cos(angle));
  });
  const boundary = MeshBuilder.CreateLines('skill cast range', { points }, scene);
  boundary.color = Color3.FromHexString('#b9dafa');
  const drawLines = bindAimPolylines((shape) => {
    const line = MeshBuilder.CreateLines(
      shape.name,
      {
        points: shape.points.map(({ x, y, z }) => new Vector3(x, y, z)),
      },
      scene,
    );
    line.color = Color3.FromHexString(shape.color);
    line.isPickable = false;
    line.setEnabled(false);
    return (pose) => {
      line.setEnabled(!!pose);
      if (!pose) return;
      line.position.copyFromFloats(pose.position.x, pose.position.y, pose.position.z);
      line.scaling.z = pose.length;
      line.rotation.y = pose.yaw;
    };
  });
  const parts = [boundary, footprint, disc, arrival];
  for (const part of [boundary, footprint, arrival]) part.isPickable = false;
  for (const part of parts) part.setEnabled(false);
  return (aim: CombatAim | null) => {
    if (!aim) {
      drawFlight(null);
      drawLines([]);
      for (const part of parts) part.setEnabled(false);
      return;
    }
    const style = aimGuideStyle(aim);
    ink.emissiveColor = Color3.FromHexString(style.color);
    drawFlight(aim);
    const { arrival: end, extent, footprint: impact, field } = style;
    arrival.setEnabled(!!end);
    if (end) arrival.position.set(end.x, 0.12, end.z);
    boundary.setEnabled(!!extent);
    if (extent) {
      boundary.position.set(extent.point.x, 0.09, extent.point.z);
      boundary.scaling.set(extent.radius, 1, extent.radius);
    }
    footprint.setEnabled(!!impact);
    if (impact) {
      footprint.scaling.set(impact.radius, 1, impact.radius);
      footprint.position.set(impact.point.x, 0.12, impact.point.z);
    }
    disc.setEnabled(!!field);
    if (field) {
      fill.emissiveColor = ink.emissiveColor;
      disc.position.set(field.point.x, 0.085, field.point.z);
      disc.scaling.set(field.radius, field.radius, 1);
    }
    drawLines(style.lines);
  };
}
