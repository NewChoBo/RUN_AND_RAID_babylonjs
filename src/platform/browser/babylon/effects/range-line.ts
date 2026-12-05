import { CreateTorusVertexData, Geometry, type Mesh, type Scene } from '@babylonjs/core';

const lines = new WeakMap<Scene, Map<number, Geometry>>();

/**
 * Gives a ring that marks a range a line of one width whatever its radius. The ring is a unit
 * torus scaled to its radius, so a line `width` metres wide needs a tube of `width / radius`;
 * each such tube is built once for a scene and shared. The outer edge of the line is the radius.
 */
export function setRangeLine(ring: Mesh, radius: number, width: number) {
  if (!(radius > 0)) return;
  const scene = ring.getScene();
  let made = lines.get(scene);
  if (!made) {
    made = new Map();
    lines.set(scene, made);
    scene.onDisposeObservable.addOnce(() => lines.delete(scene));
  }
  // Thousandths of the radius: fine enough that no two radii in play share a visibly wrong line.
  const tube = Math.max(1, Math.round((1000 * width) / radius));
  let geometry = made.get(tube);
  if (!geometry) {
    const thickness = tube / 1000;
    geometry = new Geometry(
      Geometry.RandomId(),
      scene,
      CreateTorusVertexData({ diameter: 2 - thickness, thickness, tessellation: 64 }),
    );
    made.set(tube, geometry);
  }
  if (ring.geometry !== geometry) {
    // Babylon otherwise keeps the index range of the shape it replaces.
    ring.releaseSubMeshes();
    geometry.applyToMesh(ring);
  }
}
