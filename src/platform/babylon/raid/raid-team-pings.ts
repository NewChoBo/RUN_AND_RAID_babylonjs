import { Color3, Mesh, StandardMaterial, Vector3, VertexData, type Scene } from '@babylonjs/core';
import { activeTeamCall, type RaidPoint, type RaidView } from '../../../game/raid/raid-view.ts';
import { raidRunnerHeight } from '../../../game/raid/runner-motion.ts';
import { createRaidPingArrow } from './raid-ping-arrow.ts';

function focusMarker(scene: Scene) {
  const mesh = new Mesh('team attack request', scene);
  const data = new VertexData();
  // Two triangular contours give the gold pointer an opaque outline on fire, sky and stone.
  const outer = [
    [-0.5, 0.64],
    [0.5, 0.64],
    [0, 0],
  ] as const;
  const inner = [
    [-0.36, 0.56],
    [0.36, 0.56],
    [0, 0.12],
  ] as const;
  data.positions = [...outer, ...inner, ...inner].flatMap(([x, y]) => [x, y, 0]);
  data.indices = [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 2, 0, 3, 2, 3, 5, 6, 7, 8];
  const border = [0.16, 0.075, 0.025, 1];
  data.colors = [
    ...Array(6).fill(border),
    [1, 0.96, 0.68, 1],
    [1, 0.78, 0.27, 1],
    [1, 0.49, 0.04, 1],
  ].flat();
  data.applyToMesh(mesh);
  const material = new StandardMaterial('team attack gold', scene);
  material.emissiveColor = Color3.White();
  material.disableLighting = true;
  material.backFaceCulling = false;
  material.fogEnabled = false;
  mesh.material = material;
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  mesh.isPickable = false;
  mesh.setEnabled(false);
  return mesh;
}

export function createRaidTeamPings(scene: Scene) {
  const marker = focusMarker(scene);
  const drawArrow = createRaidPingArrow(scene);
  return (
    view: RaidView,
    positions: readonly RaidPoint[],
    subtick: number,
    slot: number,
    barHeight: (slot: number) => number,
    carriage: RaidPoint,
    wagonHeight: number,
  ) => {
    const local = view.runners[slot]!;
    const call = activeTeamCall(view, local.team);
    const target = call && 'target' in call ? call.target : undefined;
    const runner = typeof target === 'number' ? view.runners[target] : undefined;
    const point =
      target === 'wagon'
        ? carriage
        : runner && !runner.respawn && (runner.heroView.concealedUntil ?? 0) <= view.tick
          ? positions[runner.slot]
          : undefined;
    drawArrow(local.respawn ? null : call, positions[slot]!, point, carriage.x);
    if (!point) {
      marker.setEnabled(false);
      return;
    }
    const height = runner
      ? barHeight(runner.slot) + raidRunnerHeight(runner, subtick) + 0.25
      : wagonHeight;
    marker.position.set(point.x, height, point.z);
    // Give even distant targets a readable pointer on a landscape phone.
    const camera = scene.activeCamera;
    marker.scaling.setAll(
      camera
        ? Math.max(0.55, Vector3.Distance(camera.globalPosition, marker.position) * 0.042)
        : 0.55,
    );
    marker.setEnabled(true);
  };
}
