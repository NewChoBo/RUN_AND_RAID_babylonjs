import { Color3, Mesh, StandardMaterial, VertexData, type Scene } from '@babylonjs/core';
import type { sampleChargeWind } from '#presentation/combat/effects/status/charge-wind.ts';
import { createFlightLights } from './flight-lights.ts';
import { lightSpriteMaterial } from './light-sprite.ts';

function createArc(scene: Scene) {
  const mesh = new Mesh('charge wind arc', scene);
  const vertices = new VertexData();
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const segments = 24;
  for (let i = 0; i <= segments; i++) {
    const progress = i / segments;
    const angle = 2.55 * progress;
    const bulge = Math.sin(Math.PI * progress);
    for (const [edge, alpha] of [
      [-0.17, 0],
      [0, 1],
      [0.1, 0],
    ] as const) {
      const radius = 1 - progress * 0.19 + edge * bulge;
      positions.push(Math.cos(angle) * radius, bulge * 0.09, Math.sin(angle) * radius);
      colors.push(1, 1, 1, alpha * bulge);
    }
    if (i) {
      const v = 3 * i;
      indices.push(v - 3, v, v - 2, v, v + 1, v - 2, v - 2, v + 1, v - 1, v + 1, v + 2, v - 1);
    }
  }
  vertices.positions = positions;
  vertices.colors = colors;
  vertices.indices = indices;
  vertices.applyToMesh(mesh);
  mesh.isPickable = false;
  mesh.hasVertexAlpha = true;
  return mesh;
}

export function createChargeWind(scene: Scene) {
  const core = createFlightLights(scene, 'charge wind core');
  const arcs: Mesh[] = [];
  const inks = new Map<string, StandardMaterial>();
  let count = 0;
  return {
    draw(frame: ReturnType<typeof sampleChargeWind>) {
      if (!frame) return;
      const glow = frame.core;
      if (glow)
        core.draw(
          glow.x,
          glow.y,
          glow.z,
          glow.width,
          glow.opacity,
          lightSpriteMaterial(scene, glow.color, 'glint'),
        );
      const wind = frame.wind;
      if (!wind) return;
      let material = inks.get(wind.color);
      if (!material) {
        material = new StandardMaterial('charge wind ribbon', scene);
        material.emissiveColor = Color3.FromHexString(wind.color);
        material.disableLighting = true;
        material.backFaceCulling = false;
        material.disableDepthWrite = true;
        inks.set(wind.color, material);
      }
      for (const arc of wind.arcs) {
        const mesh = (arcs[count++] ??= arcs[0]?.clone('charge wind arc') ?? createArc(scene));
        mesh.material = material;
        mesh.position.set(arc.x, arc.y, arc.z);
        mesh.scaling.set(arc.radius, 1, arc.radius);
        mesh.rotation.y = arc.angle;
        mesh.visibility = arc.opacity;
        mesh.setEnabled(true);
      }
    },
    end() {
      core.end();
      for (let i = count; i < arcs.length; i++) arcs[i]!.setEnabled(false);
      count = 0;
    },
  };
}
