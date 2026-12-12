import { Matrix } from '@babylonjs/core/Maths/math.vector.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { Shape } from '@run-and-raid/engine-core/contract/frame.ts';

/** A contract shape that fills a box one metre on each side, centred on its origin. */
export function unitShape(scene: Scene, shape: Shape, name: string = shape): Mesh {
  switch (shape) {
    case 'box':
      return MeshBuilder.CreateBox(name, { size: 1 }, scene);
    case 'sphere':
      return MeshBuilder.CreateSphere(name, { diameter: 1, segments: 12 }, scene);
    case 'cylinder':
      return MeshBuilder.CreateCylinder(name, { height: 1, diameter: 1 }, scene);
    case 'cone':
      return MeshBuilder.CreateCylinder(
        name,
        { height: 1, diameterTop: 0, diameterBottom: 1 },
        scene,
      );
    case 'dome': {
      const dome = MeshBuilder.CreateSphere(name, { diameter: 1, segments: 12, slice: 0.5 }, scene);
      dome.bakeTransformIntoVertices(
        Matrix.Translation(0, -0.25, 0).multiply(Matrix.Scaling(1, 2, 1)),
      );
      return dome;
    }
    case 'octahedron':
      // Babylon's octahedron reaches 1.414214 along each axis.
      return MeshBuilder.CreatePolyhedron(name, { type: 1, size: 0.5 / 1.414214 }, scene);
  }
}
