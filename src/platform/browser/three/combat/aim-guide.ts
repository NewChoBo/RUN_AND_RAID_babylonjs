import { threeX, threeYaw } from '@run-and-raid/engine-driver-three/game-coordinates.ts';
import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  type Scene,
} from 'three';
import type { CombatAim, CombatPoint } from '#game/combat/combat-state.ts';
import {
  aimFlight,
  aimGuideStyle,
  bindAimPolylines,
  aimSectorSegments,
  sampleAimSector,
} from '#presentation/combat/aim-guide.ts';

function guideLine(scene: Scene, vertices: number) {
  const buffer = new BufferAttribute(new Float32Array(3 * vertices), 3);
  const line = new Line(
    new BufferGeometry().setAttribute('position', buffer),
    new LineBasicMaterial({ depthWrite: false }),
  );
  line.visible = false;
  line.frustumCulled = false;
  scene.add(line);
  return {
    line,
    draw(color: string, count: number, position: (i: number) => readonly [number, number, number]) {
      for (let i = 0; i < count; i++) buffer.setXYZ(i, ...position(i));
      buffer.needsUpdate = true;
      line.geometry.setDrawRange(0, count);
      line.material.color.set(color);
      line.visible = true;
    },
  };
}

export function createAimGuide(scene: Scene, signal: AbortSignal) {
  const ring = new RingGeometry(0.965, 1, 64).rotateX(-Math.PI / 2);
  const makeDisc = (geometry: BufferGeometry, opacity: number) => {
    const mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, side: DoubleSide }),
    );
    scene.add(mesh);
    mesh.visible = false;
    return mesh;
  };
  const extent = makeDisc(ring, 0.53);
  const impact = makeDisc(ring, 0.9);
  const arrival = makeDisc(ring, 0.9);
  const field = makeDisc(new CircleGeometry(1, 48).rotateX(-Math.PI / 2), 0.18);
  const lineNodes: ReturnType<typeof guideLine>['line'][] = [];
  const drawLines = bindAimPolylines((shape) => {
    const { line, draw } = guideLine(scene, shape.points.length);
    draw(shape.color, shape.points.length, (i) => {
      const { x, y, z } = shape.points[i]!;
      return [threeX(x), y, z];
    });
    line.name = shape.name;
    line.visible = false;
    lineNodes.push(line);
    return (pose) => {
      line.visible = !!pose;
      if (!pose) return;
      line.position.set(threeX(pose.position.x), pose.position.y, pose.position.z);
      line.rotation.y = threeYaw(pose.yaw);
      line.scale.z = pose.length;
    };
  });
  const outline = guideLine(scene, aimSectorSegments + 3);
  const lanes = new Mesh(
    new BufferGeometry(),
    new MeshBasicMaterial({
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  lanes.geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(aimSectorSegments * 9), 3),
  );
  lanes.frustumCulled = false;
  lanes.visible = false;
  scene.add(lanes);
  const nodes = [extent, impact, arrival, field, ...lineNodes, outline.line, lanes];
  signal.addEventListener(
    'abort',
    () => {
      for (const geometry of new Set(nodes.map((node) => node.geometry))) geometry.dispose();
      for (const node of nodes) node.material.dispose();
    },
    { once: true },
  );

  function disc(
    mesh: typeof impact,
    point: CombatPoint,
    radius: number,
    height: number,
    color: string,
  ) {
    mesh.visible = radius > 0;
    mesh.position.set(threeX(point.x), height, point.z);
    mesh.scale.setScalar(radius);
    mesh.material.color.set(color);
  }

  return (aim: CombatAim | null) => {
    for (const node of nodes) node.visible = false;
    if (!aim) return;
    const style = aimGuideStyle(aim);
    if (style.extent) disc(extent, style.extent.point, style.extent.radius, 0.08, '#b9dafa');
    if (style.footprint)
      disc(impact, style.footprint.point, style.footprint.radius, 0.13, style.color);
    if (style.field) disc(field, style.field.point, style.field.radius, 0.085, style.color);
    if (style.arrival) disc(arrival, style.arrival, 0.42, 0.12, style.color);
    const { origin } = aim;
    drawLines(style.lines);
    const flight = aimFlight(aim);
    if (!flight || flight.distance <= 0) return;
    const point = (angle: number, at = flight.distance): [number, number, number] => [
      threeX(origin.x + Math.sin(flight.yaw + angle) * at),
      0.15,
      origin.z + Math.cos(flight.yaw + angle) * at,
    ];
    const start = point(0, 0);
    if (flight.sector) {
      const rim = sampleAimSector(flight.angles, point);
      outline.draw(style.color, rim.length + 2, (i) => rim[i - 1] ?? start);
      const buffer = lanes.geometry.getAttribute('position');
      for (let i = 0; i < rim.length - 1; i++) {
        buffer.setXYZ(i * 3, ...start);
        buffer.setXYZ(i * 3 + 1, ...rim[i]!);
        buffer.setXYZ(i * 3 + 2, ...rim[i + 1]!);
      }
      buffer.needsUpdate = true;
      lanes.material.color.set(style.color);
      lanes.visible = true;
    } else {
      const full = point(0);
      const tip = point(0, flight.distance * 0.86);
      const dx = Math.cos(flight.yaw) * 0.27;
      const dz = Math.sin(flight.yaw) * 0.27;
      const points = [
        start,
        full,
        [tip[0] - dx, tip[1], tip[2] - dz],
        full,
        [tip[0] + dx, tip[1], tip[2] + dz],
      ] as const;
      outline.draw(style.color, points.length, (i) => points[i]!);
    }
  };
}
