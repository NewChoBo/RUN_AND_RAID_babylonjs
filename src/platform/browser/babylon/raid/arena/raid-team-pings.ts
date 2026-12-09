import { Color3, Mesh, StandardMaterial, VertexData, type Scene } from '@babylonjs/core';
import { activeTeamCall, type RaidView } from '#game/raid/raid-view.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { createRaidPingArrow } from './raid-ping-arrow.ts';

/** A spot on the ground in game metres. */
type GroundPoint = Readonly<{ x: number; z: number }>;

function focusMarker(scene: Scene) {
  const mesh = new Mesh('team attack request', scene);
  const data = new VertexData();
  const positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  // Swift's footage shows a vertical blade grading from orange-red at the guard to gold at the tip.
  function face(fill: 'edge' | 'gold', ...points: [number, number][]) {
    const first = positions.length / 3;
    for (const [x, y] of points) {
      positions.push(x, y, 0);
      if (fill === 'edge') colors.push(0.1, 0.025, 0, 1);
      else colors.push(1, 0.77 - 0.64 * y, 0, 1);
    }
    for (let i = 2; i < points.length; i++) indices.push(first, first + i - 1, first + i);
  }
  face('edge', [0, 0], [-0.105, 0.22], [-0.115, 0.79], [0.115, 0.79], [0.105, 0.22]);
  face('edge', [-0.055, 0.78], [-0.055, 1.02], [0.055, 1.02], [0.055, 0.78]);
  face('edge', [-0.08, 1], [-0.055, 1.08], [0.055, 1.08], [0.08, 1]);
  face('edge', [-0.18, 0.76], [-0.17, 0.83], [0.17, 0.83], [0.18, 0.76]);
  face('gold', [0, 0.035], [-0.084, 0.23], [-0.09, 0.78], [0.09, 0.78], [0.084, 0.23]);
  face('gold', [-0.033, 0.81], [-0.033, 1.03], [0.033, 1.03], [0.033, 0.81]);
  face('gold', [-0.052, 1.015], [-0.036, 1.055], [0.036, 1.055], [0.052, 1.015]);
  face('gold', [-0.157, 0.778], [-0.147, 0.814], [0.147, 0.814], [0.157, 0.778]);
  data.positions = positions;
  data.indices = indices;
  data.colors = colors;
  data.applyToMesh(mesh);
  const material = new StandardMaterial('team attack gold', scene);
  material.emissiveColor = Color3.White();
  material.disableLighting = material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.fogEnabled = false;
  mesh.material = material;
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  mesh.scaling.setAll(1.65);
  mesh.isPickable = false;
  mesh.setEnabled(false);
  return mesh;
}

export function createRaidTeamPings(scene: Scene) {
  const marker = focusMarker(scene);
  const drawArrow = createRaidPingArrow(scene);
  return (
    view: RaidView,
    positions: readonly GroundPoint[],
    subtick: number,
    slot: number,
    barHeight: (slot: number) => number,
    carriage: GroundPoint,
    wagonHeight: number,
  ) => {
    const local = view.combatants[slot]!;
    const call = activeTeamCall(view, local.team);
    const target = call && 'target' in call ? call.target : undefined;
    const runner = typeof target === 'number' ? view.combatants[target] : undefined;
    const point =
      target === 'wagon'
        ? carriage
        : runner && !runner.respawn && (runner.heroView.concealedUntil ?? 0) <= view.tick
          ? positions[runner.slot]
          : undefined;
    drawArrow(call && 'movement' in call ? call.movement : undefined);
    if (!point) {
      marker.setEnabled(false);
      return;
    }
    const height = runner
      ? barHeight(runner.slot) + combatantHeight(runner, subtick) + 0.85
      : wagonHeight;
    marker.position.set(point.x, height, point.z);
    marker.setEnabled(true);
  };
}
