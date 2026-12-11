import type { Shape } from '@run-and-raid/engine-core/contract/frame.ts';

export interface MeshArrays {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly uvs: Float32Array;
}

/** Triangles with one normal per face, from corner positions and triangle corners. */
export function flatArrays(
  corners: readonly number[],
  triangles: readonly number[],
  outward = false,
): MeshArrays {
  const count = triangles.length;
  const positions = new Float32Array(3 * count);
  const normals = new Float32Array(3 * count);
  for (let at = 0; at < count; at += 3) {
    const [a, b, c] = [triangles[at]!, triangles[at + 1]!, triangles[at + 2]!].map((index) => [
      corners[3 * index]!,
      corners[3 * index + 1]!,
      corners[3 * index + 2]!,
    ]) as [number[], number[], number[]];
    const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
    const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
    if (outward) {
      // A shape around the origin faces away from it: turn any triangle that faces in.
      const middle = [0, 1, 2].map((axis) => a[axis]! + b[axis]! + c[axis]!);
      const facing =
        (u[1]! * v[2]! - u[2]! * v[1]!) * middle[0]! +
        (u[2]! * v[0]! - u[0]! * v[2]!) * middle[1]! +
        (u[0]! * v[1]! - u[1]! * v[0]!) * middle[2]!;
      if (facing < 0) {
        [b[0], c[0], b[1], c[1], b[2], c[2]] = [c[0]!, b[0]!, c[1]!, b[1]!, c[2]!, b[2]!];
        for (let axis = 0; axis < 3; axis++) {
          u[axis] = b[axis]! - a[axis]!;
          v[axis] = c[axis]! - a[axis]!;
        }
      }
    }
    let n = [
      u[1]! * v[2]! - u[2]! * v[1]!,
      u[2]! * v[0]! - u[0]! * v[2]!,
      u[0]! * v[1]! - u[1]! * v[0]!,
    ];
    const length = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    n = n.map((value) => value / length);
    for (const [corner, point] of [a, b, c].entries()) {
      positions.set(point, 3 * (at + corner));
      normals.set(n, 3 * (at + corner));
    }
  }
  return {
    positions,
    normals,
    indices: Uint32Array.from({ length: count }, (_, index) => index),
    uvs: new Float32Array(2 * count),
  };
}

/** A body of revolution about +Y through rings of `[radius, height]`, closed by its end rings. */
function lathe(profile: readonly (readonly [number, number])[], sides: number) {
  const corners: number[] = [];
  const triangles: number[] = [];
  for (const [radius, height] of profile)
    for (let side = 0; side < sides; side++) {
      const angle = (side / sides) * 2 * Math.PI;
      corners.push(radius * Math.sin(angle), height, radius * Math.cos(angle));
    }
  for (let ring = 0; ring + 1 < profile.length; ring++)
    for (let side = 0; side < sides; side++) {
      const a = ring * sides + side;
      const b = ring * sides + ((side + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      triangles.push(a, c, b, b, c, d);
    }
  return { corners, triangles };
}

function smoothNormals(arrays: MeshArrays) {
  // Average the face normals of corners that share a place, so curved bodies shade smoothly.
  const sums = new Map<string, [number, number, number]>();
  const key = (index: number) =>
    [0, 1, 2].map((axis) => arrays.positions[3 * index + axis]!.toFixed(4)).join(',');
  for (let index = 0; index < arrays.positions.length / 3; index++) {
    const sum = sums.get(key(index)) ?? [0, 0, 0];
    for (let axis = 0; axis < 3; axis++) sum[axis]! += arrays.normals[3 * index + axis]!;
    sums.set(key(index), sum);
  }
  for (let index = 0; index < arrays.positions.length / 3; index++) {
    const sum = sums.get(key(index))!;
    const length = Math.hypot(...sum) || 1;
    for (let axis = 0; axis < 3; axis++) arrays.normals[3 * index + axis] = sum[axis]! / length;
  }
  return arrays;
}

const sphereProfile = (rings: number, from: number) =>
  Array.from({ length: rings + 1 }, (_, ring) => {
    const angle = from + ((Math.PI - from) * ring) / rings;
    return [0.5 * Math.sin(angle), 0.5 * Math.cos(angle)] as const;
  }).reverse();

/** Every shape fills a box one metre on each side, centred on its origin. */
export function shapeArrays(shape: Shape): MeshArrays {
  switch (shape) {
    case 'box': {
      const corners = [];
      for (let corner = 0; corner < 8; corner++)
        corners.push(corner & 1 ? 0.5 : -0.5, corner & 2 ? 0.5 : -0.5, corner & 4 ? 0.5 : -0.5);
      const faces = [
        [0, 2, 3, 1],
        [4, 5, 7, 6],
        [0, 1, 5, 4],
        [2, 6, 7, 3],
        [0, 4, 6, 2],
        [1, 3, 7, 5],
      ];
      return flatArrays(
        corners,
        faces.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]),
        true,
      );
    }
    case 'octahedron': {
      const corners = [0.5, 0, 0, -0.5, 0, 0, 0, 0.5, 0, 0, -0.5, 0, 0, 0, 0.5, 0, 0, -0.5];
      const triangles = [2, 4, 0, 2, 1, 4, 2, 5, 1, 2, 0, 5, 3, 0, 4, 3, 4, 1, 3, 1, 5, 3, 5, 0];
      return flatArrays(corners, triangles, true);
    }
    case 'cylinder': {
      const { corners, triangles } = lathe(
        [
          [0, -0.5],
          [0.5, -0.5],
          [0.5, 0.5],
          [0, 0.5],
        ],
        24,
      );
      return flatArrays(corners, triangles, true);
    }
    case 'cone': {
      const { corners, triangles } = lathe(
        [
          [0, -0.5],
          [0.5, -0.5],
          [0, 0.5],
        ],
        24,
      );
      return flatArrays(corners, triangles, true);
    }
    case 'sphere': {
      const { corners, triangles } = lathe(sphereProfile(12, 0), 24);
      return smoothNormals(flatArrays(corners, triangles, true));
    }
    case 'dome': {
      // The upper half of a sphere, stretched to fill the box from its floor to its top.
      const { corners, triangles } = lathe(sphereProfile(8, Math.PI / 2), 24);
      for (let index = 1; index < corners.length; index += 3)
        corners[index] = 2 * corners[index]! - 0.5;
      return smoothNormals(flatArrays(corners, triangles, true));
    }
  }
}

/**
 * A smooth sphere of diameter 1 whose U runs once around its upright axis, from +Z towards +X,
 * and whose V runs from its foot to its crown, for a skin patterned around a shell.
 */
export function uvSphereArrays(rings = 16, sides = 32): MeshArrays {
  const count = (rings + 1) * (sides + 1);
  const positions = new Float32Array(3 * count);
  const normals = new Float32Array(3 * count);
  const uvs = new Float32Array(2 * count);
  for (let ring = 0; ring <= rings; ring++) {
    const v = ring / rings;
    const polar = Math.PI * (1 - v);
    for (let side = 0; side <= sides; side++) {
      const u = side / sides;
      const angle = 2 * Math.PI * u;
      const at = ring * (sides + 1) + side;
      const normal = [
        Math.sin(polar) * Math.sin(angle),
        Math.cos(polar),
        Math.sin(polar) * Math.cos(angle),
      ];
      normals.set(normal, 3 * at);
      positions.set(
        normal.map((value) => value / 2),
        3 * at,
      );
      uvs.set([u, v], 2 * at);
    }
  }
  const indices: number[] = [];
  for (let ring = 0; ring < rings; ring++)
    for (let side = 0; side < sides; side++) {
      const a = ring * (sides + 1) + side;
      const b = a + 1;
      const c = a + sides + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  return { positions, normals, indices: Uint32Array.from(indices), uvs };
}

/** A faceted rock: an icosahedron of radius 0.5 with one normal per face. */
export function rockArrays(): MeshArrays {
  const t = (1 + Math.sqrt(5)) / 2;
  const scale = 0.5 / Math.hypot(1, t);
  const corners = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].flatMap((corner) => corner.map((value) => value * scale));
  // prettier-ignore
  const triangles = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6,
    7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7,
    9, 8, 1,
  ];
  return flatArrays(corners, triangles, true);
}

/** A flat square of side 2 on the ground plane, with texture coordinates. */
export function groundSquare(): MeshArrays {
  return {
    positions: new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    indices: new Uint32Array([0, 2, 1, 0, 3, 2]),
    uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
  };
}

/** A square of side 1 facing -Z, as a sprite faces the camera. */
export function screenSquare(): MeshArrays {
  return {
    positions: new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]),
    normals: new Float32Array([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
  };
}

/** Flat triangles from world points, three per triangle, with upward normals. */
export function groundTriangles(points: readonly number[]): MeshArrays {
  const count = points.length / 3;
  const normals = new Float32Array(points.length);
  for (let index = 0; index < count; index++) normals[3 * index + 1] = 1;
  return {
    positions: Float32Array.from(points),
    normals,
    indices: Uint32Array.from({ length: count }, (_, index) => index),
    uvs: new Float32Array(2 * count),
  };
}
