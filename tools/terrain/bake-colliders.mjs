// Bake each placed model's collision boxes from its mesh.
//
//   node tools/terrain/bake-colliders.mjs           writes src/content/terrain/medieval-colliders.ts
//   node tools/terrain/bake-colliders.mjs --check   fails if that file is stale
//
// A model is cut into voxels. Voxels a triangle passes through are its surface; everything the
// outside can reach without crossing the surface is air, and the rest is solid: a shut house is
// solid inside, an arch is open below its lintel. Solid voxels are then merged into as few boxes
// as a greedy sweep finds, in the model's own units. docs/architecture/TERRAIN.md#배치물
import console from 'node:console';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const models = join(root, 'public/assets/terrain/medieval');
const output = join(root, 'src/content/terrain/medieval-colliders.ts');
/** Voxel side in model units: one hex tile is two units, so 0.04 is about a quarter metre at 6×. */
const voxel = 0.06;
/** Models that never stop anything, or stand only past the map: they get no boxes. */
const skipped = new Set(['flag', 'hills-a', 'mountain-a-grass', 'mountain-b']);

// --- glTF ---------------------------------------------------------------------------------

function readGlb(file) {
  const bytes = readFileSync(file);
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8'));
  const binStart = 20 + jsonLength + 8;
  return { json, bin: bytes.subarray(binStart) };
}

function accessor(gltf, bin, index) {
  const access = gltf.accessors[index];
  const view = gltf.bufferViews[access.bufferView];
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[access.type];
  const Kind = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[
    access.componentType
  ];
  const offset = (view.byteOffset ?? 0) + (access.byteOffset ?? 0);
  const stride = view.byteStride ?? size * Kind.BYTES_PER_ELEMENT;
  const out = new Float64Array(access.count * size);
  const data = new DataView(bin.buffer, bin.byteOffset);
  const read = {
    5126: (at) => data.getFloat32(at, true),
    5125: (at) => data.getUint32(at, true),
    5123: (at) => data.getUint16(at, true),
    5121: (at) => data.getUint8(at),
  }[access.componentType];
  for (let i = 0; i < access.count; i++)
    for (let c = 0; c < size; c++)
      out[i * size + c] = read(offset + i * stride + c * Kind.BYTES_PER_ELEMENT);
  return out;
}

const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a, b) {
  const out = Array.from({ length: 16 }, () => 0);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++)
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}
function local(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx,
    2 * (x * y + z * w) * sx,
    2 * (x * z - y * w) * sx,
    0,
    2 * (x * y - z * w) * sy,
    (1 - 2 * (x * x + z * z)) * sy,
    2 * (y * z + x * w) * sy,
    0,
    2 * (x * z + y * w) * sz,
    2 * (y * z - x * w) * sz,
    (1 - 2 * (x * x + y * y)) * sz,
    0,
    tx,
    ty,
    tz,
    1,
  ];
}

/** Every triangle of the default scene, in model units, as flat [ax, ay, az, bx, ...] lists. */
function triangles(file) {
  const { json: gltf, bin } = readGlb(file);
  const out = [];
  function visit(index, parent) {
    const node = gltf.nodes[index];
    const world = multiply(parent, local(node));
    if (node.mesh !== undefined)
      for (const primitive of gltf.meshes[node.mesh].primitives) {
        const positions = accessor(gltf, bin, primitive.attributes.POSITION);
        const count = positions.length / 3;
        const indices =
          primitive.indices === undefined
            ? Array.from({ length: count }, (_, i) => i)
            : accessor(gltf, bin, primitive.indices);
        const at = (i) => {
          const x = positions[i * 3],
            y = positions[i * 3 + 1],
            z = positions[i * 3 + 2];
          return [
            world[0] * x + world[4] * y + world[8] * z + world[12],
            world[1] * x + world[5] * y + world[9] * z + world[13],
            world[2] * x + world[6] * y + world[10] * z + world[14],
          ];
        };
        for (let t = 0; t + 2 < indices.length; t += 3)
          out.push([...at(indices[t]), ...at(indices[t + 1]), ...at(indices[t + 2])]);
      }
    for (const child of node.children ?? []) visit(child, world);
  }
  for (const index of gltf.scenes[gltf.scene ?? 0].nodes) visit(index, identity());
  return out;
}

// --- voxels -------------------------------------------------------------------------------

/** Whether the triangle overlaps the axis-aligned box (centre c, half size h): the SAT test. */
function triangleOverlapsBox(tri, c, h) {
  const v = [0, 1, 2].map((k) => [tri[k * 3] - c[0], tri[k * 3 + 1] - c[1], tri[k * 3 + 2] - c[2]]);
  const e = [0, 1, 2].map((k) => v[(k + 1) % 3].map((value, i) => value - v[k][i]));
  for (let a = 0; a < 3; a++) {
    const min = Math.min(v[0][a], v[1][a], v[2][a]),
      max = Math.max(v[0][a], v[1][a], v[2][a]);
    if (min > h[a] || max < -h[a]) return false;
  }
  const n = [
    e[0][1] * e[1][2] - e[0][2] * e[1][1],
    e[0][2] * e[1][0] - e[0][0] * e[1][2],
    e[0][0] * e[1][1] - e[0][1] * e[1][0],
  ];
  const d = n[0] * v[0][0] + n[1] * v[0][1] + n[2] * v[0][2];
  const r = h[0] * Math.abs(n[0]) + h[1] * Math.abs(n[1]) + h[2] * Math.abs(n[2]);
  if (Math.abs(d) > r) return false;
  for (const edge of e)
    for (let a = 0; a < 3; a++) {
      const axis = [0, 0, 0];
      axis[(a + 1) % 3] = -edge[(a + 2) % 3];
      axis[(a + 2) % 3] = edge[(a + 1) % 3];
      const p = v.map((point) => point[0] * axis[0] + point[1] * axis[1] + point[2] * axis[2]);
      const radius = h[0] * Math.abs(axis[0]) + h[1] * Math.abs(axis[1]) + h[2] * Math.abs(axis[2]);
      if (Math.min(...p) > radius || Math.max(...p) < -radius) return false;
    }
  return true;
}

function solidVoxels(tris) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const tri of tris)
    for (let k = 0; k < 3; k++)
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], tri[k * 3 + a]);
        max[a] = Math.max(max[a], tri[k * 3 + a]);
      }
  // One voxel of air around the model, so the outside can flow all round it.
  const origin = min.map((value) => value - voxel);
  const size = max.map((value, a) => Math.ceil((value - origin[a]) / voxel) + 2);
  const [nx, ny, nz] = size;
  const index = (x, y, z) => (y * nz + z) * nx + x;
  const surface = new Uint8Array(nx * ny * nz);
  const half = [voxel / 2, voxel / 2, voxel / 2];
  for (const tri of tris) {
    const lo = [0, 1, 2].map((a) =>
      Math.max(0, Math.floor((Math.min(tri[a], tri[3 + a], tri[6 + a]) - origin[a]) / voxel)),
    );
    const hi = [0, 1, 2].map((a) =>
      Math.min(
        size[a] - 1,
        Math.floor((Math.max(tri[a], tri[3 + a], tri[6 + a]) - origin[a]) / voxel),
      ),
    );
    for (let y = lo[1]; y <= hi[1]; y++)
      for (let z = lo[2]; z <= hi[2]; z++)
        for (let x = lo[0]; x <= hi[0]; x++) {
          const i = index(x, y, z);
          if (surface[i]) continue;
          const centre = [
            origin[0] + (x + 0.5) * voxel,
            origin[1] + (y + 0.5) * voxel,
            origin[2] + (z + 0.5) * voxel,
          ];
          if (triangleOverlapsBox(tri, centre, half)) surface[i] = 1;
        }
  }
  // Flood the air in from the edges; what it never reaches is solid.
  const air = new Uint8Array(surface.length);
  const queue = [];
  const enter = (x, y, z) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return;
    const i = index(x, y, z);
    if (air[i] || surface[i]) return;
    air[i] = 1;
    queue.push(i);
  };
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++)
        if (x === 0 || y === 0 || z === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1)
          enter(x, y, z);
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % nx,
      z = Math.floor(i / nx) % nz,
      y = Math.floor(i / (nx * nz));
    enter(x + 1, y, z);
    enter(x - 1, y, z);
    enter(x, y + 1, z);
    enter(x, y - 1, z);
    enter(x, y, z + 1);
    enter(x, y, z - 1);
  }
  const solid = new Uint8Array(surface.length);
  for (let i = 0; i < solid.length; i++) solid[i] = air[i] ? 0 : 1;
  return { solid, size, origin, index };
}

/** Merge solid voxels into boxes: grow along x, then z, then y, from the lowest corner left. */
function boxes({ solid, size, origin, index }) {
  const [nx, ny, nz] = size;
  const used = new Uint8Array(solid.length);
  const free = (x, y, z) => solid[index(x, y, z)] && !used[index(x, y, z)];
  const out = [];
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        if (!free(x, y, z)) continue;
        let x1 = x;
        while (x1 + 1 < nx && free(x1 + 1, y, z)) x1++;
        let z1 = z;
        const rowFree = (zz, yy) => {
          for (let xx = x; xx <= x1; xx++) if (!free(xx, yy, zz)) return false;
          return true;
        };
        while (z1 + 1 < nz && rowFree(z1 + 1, y)) z1++;
        let y1 = y;
        const layerFree = (yy) => {
          for (let zz = z; zz <= z1; zz++) if (!rowFree(zz, yy)) return false;
          return true;
        };
        while (y1 + 1 < ny && layerFree(y1 + 1)) y1++;
        for (let yy = y; yy <= y1; yy++)
          for (let zz = z; zz <= z1; zz++)
            for (let xx = x; xx <= x1; xx++) used[index(xx, yy, zz)] = 1;
        const lo = [x, y, z].map((v, a) => origin[a] + v * voxel);
        const hi = [x1, y1, z1].map((v, a) => origin[a] + (v + 1) * voxel);
        out.push([lo, hi]);
      }
  return out;
}

// --- output -------------------------------------------------------------------------------

const round = (value) => Math.round(value * 1000) / 1000;
const entries = [];
for (const file of readdirSync(models)
  .filter((name) => name.endsWith('.glb'))
  .sort()) {
  const model = basename(file, '.glb');
  if (skipped.has(model)) continue;
  const found = boxes(solidVoxels(triangles(join(models, file))));
  // [x, z, halfX, halfZ, bottom, height] in model units, the base at y = 0.
  const rows = found.map(([lo, hi]) =>
    [
      (lo[0] + hi[0]) / 2,
      (lo[2] + hi[2]) / 2,
      (hi[0] - lo[0]) / 2,
      (hi[2] - lo[2]) / 2,
      Math.max(0, lo[1]),
      hi[1],
    ].map(round),
  );
  entries.push(`  '${model}': ${JSON.stringify(rows)},`);
  console.error(`${model}: ${rows.length} boxes`);
}
const text = `// Generated by tools/terrain/bake-colliders.mjs from the models' meshes. Do not edit.
// Each box is [x, z, halfX, halfZ, bottom, height] in model units, its base at y = 0.

export const medievalColliders: Readonly<Record<string, readonly (readonly number[])[]>> = {
${entries.join('\n')}
};
`;
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== text) {
    console.error('medieval-colliders.ts is stale: run node tools/terrain/bake-colliders.mjs');
    process.exit(1);
  }
} else writeFileSync(output, text);
