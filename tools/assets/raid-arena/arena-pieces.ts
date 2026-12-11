// Builds the raid course's scenery as Babylon meshes for `bake-raid-arena.mjs` to export as GLB
// models. The game places the models; it no longer builds the scenery at run time.
import { arenaEnvironment, arenaTexture } from '#content/terrain/texture-url.ts';
import {
  Color3,
  Curve3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  RawTexture,
  StandardMaterial,
  type Scene,
  Texture,
  Vector3,
  VertexData,
} from '@babylonjs/core';
import { RAID_ELECTRIC_GRID } from '#content/raid/arena/boss-lightning.ts';
import { RAID_PARAPET, RAID_ROAD_WIDTH } from '#game/raid/raid-rules.ts';
import { effectMaterial as raidMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { RAID_ARENA_SCENERY } from '#content/raid/arena/scenery.ts';

const { spanLength, roadRows } = RAID_ARENA_SCENERY;
const halfRoad = RAID_ROAD_WIDTH / 2;
/** The strongest relief. The game scales it with the graphics strength. */
const reliefLevel = 0.48;

/** A normal map at full strength. Its tiling follows the mesh's UVs, like the colour's. */
function addStoneRelief(material: StandardMaterial, path: string) {
  const scene = material.getScene();
  const texture = new Texture(path, scene, { gammaSpace: false });
  texture.level = reliefLevel;
  material.bumpTexture = texture;
}

/** Multiply a mesh's UVs, so a tiling texture repeats without a texture transform. */
function scaleUvs(mesh: Mesh, u: number, v: number, offsetU = 0, offsetV = 0) {
  const uvs = mesh.getVerticesData('uv')!;
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = uvs[i]! * u + offsetU;
    uvs[i + 1] = uvs[i + 1]! * v + offsetV;
  }
  mesh.setVerticesData('uv', uvs);
}

// Steep faces alternate with narrow, weathered shelves above the ravine floor.
const bankX = [11.8, 15.8, 14.9, 17.1, 16.2, 19.8, 19.1, 25, 32];
const bankY = [-7.5, -2.5, 1.8, 3.5, 7.8, 9.1, 14.4, 15.2, 11.8];
const fallsAt = (side: number) => (side < 0 ? 16 : 26);

function bankPoint(side: number, z: number, ledge: number) {
  const turn = (2 * Math.PI * z) / spanLength;
  const shift = side * 1.9 + ledge * 0.12;
  const broad = Math.sin(turn * 2 + shift);
  const fracture = Math.abs(Math.sin(turn * 5 + side + ledge * 0.08));
  const ridge = Math.sin(turn * 3 + side) + Math.cos(turn * 7 - shift) * 0.32;
  return new Vector3(
    side * (bankX[ledge]! + broad * 2.5 + fracture * 1.45),
    bankY[ledge]! + ridge * (0.85 + ledge * 0.3) + broad * 1.6,
    z,
  );
}

// The water spills over a rock lip in front of the lower shelves.
function waterfallLip(side: number) {
  const z = fallsAt(side);
  const lip = bankPoint(side, z, 5);
  lip.x = bankPoint(side, z, 2).x - side * 1.15;
  return lip;
}

function canyonBank(scene: Scene) {
  const positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [],
    uvs: number[] = [];
  const ledges = bankX.length;
  const steps = 48;
  const bankStarts: number[] = [];
  const mossByLedge = [0.05, 0.12, 0.56, 0.85, 0.24, 0.83, 0.31, 0.68, 0.42];
  function vertex(
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    shade: number,
    moss: number,
  ) {
    positions.push(x, y, z);
    uvs.push(u, v);
    colors.push(
      shade * (1 - moss * 0.39),
      shade * (0.95 + moss * 0.05),
      shade * (0.9 - moss * 0.34),
      1,
    );
  }
  // Split boulders jut out from the wall. Their mossy crowns overhang a darker seam.
  function outcrop(
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
    height: number,
    seed: number,
  ) {
    const sides = 7;
    const first = positions.length / 3;
    const rings = [
      [0.74, -1],
      [0.96, -0.27],
      [1.05, -0.16],
      [0.91, 0],
    ] as const;
    for (const [ring, [radius, level]] of rings.entries()) {
      for (let j = 0; j <= sides; j++) {
        const angle = ((j % sides) / sides) * 2 * Math.PI + seed;
        const edge = 1 + Math.sin(angle * 3 + seed) * 0.16;
        const px = x + width * radius * edge * Math.cos(angle);
        const pz = z + depth * radius * edge * Math.sin(angle);
        const py = y + height * level + Math.cos(2 * angle + seed) * height * 0.075;
        const moss = ring < 2 ? 0.12 : 0.55 + Math.cos(angle * 2 - seed) * 0.31;
        const shade = [0.61, 0.68, 0.9, 1][ring]!;
        vertex(px, py, pz, (j / sides) * (width + depth) * 0.52, py / 4, shade, moss);
        if (j && ring) {
          const d = positions.length / 3 - 1,
            a = d - sides - 2;
          indices.push(a, a + 1, d - 1, a + 1, d, d - 1);
        }
      }
    }
    // Separate top vertices retain a clean cliff edge and planar crown texture.
    const rim = positions.length / 3;
    for (let j = 0; j < sides; j++) {
      const k = (first + 3 * (sides + 1) + j) * 3;
      const px = positions[k]!,
        py = positions[k + 1]!,
        pz = positions[k + 2]!;
      vertex(px, py, pz, px / 4, pz / 4, 1, 0.92);
    }
    const center = positions.length / 3;
    vertex(x, y + height * 0.08, z, x / 4, z / 4, 0.94, 0.76);
    for (let j = 0; j < sides; j++) indices.push(rim + j, rim + ((j + 1) % sides), center);
  }

  for (const side of [-1, 1]) {
    const first = positions.length / 3;
    bankStarts.push(first);
    for (let step = 0; step <= steps; step++) {
      const z = (step / steps - 0.5) * spanLength;
      for (let ledge = 0; ledge < ledges; ledge++) {
        const v = bankPoint(side, z, ledge);
        const turn = (z * 2 * Math.PI) / spanLength;
        const moss = mossByLedge[ledge]! * (0.73 + 0.27 * Math.sin(turn * 3 + side));
        const shade = 0.91 + 0.09 * Math.cos(turn * 5 + side + ledge);
        vertex(v.x, v.y, v.z, z / 6, (Math.abs(v.x) + v.y) / 6, shade, moss);
        if (step === 0 || ledge === 0) continue;
        const d = first + step * ledges + ledge;
        const a = d - ledges - 1,
          b = d - ledges,
          c = d - 1;
        if (side > 0) indices.push(a, b, c, b, d, c);
        else indices.push(a, c, b, b, c, d);
      }
    }
    for (let i = 0; i < 8; i++) {
      const seed = i * 4.37 + side;
      const z = -30 + i * 8.4 + Math.sin(seed) * 1.3;
      if (Math.abs(z - fallsAt(side)) < 6) continue;
      const ledge = i % 3 === 0 ? 6 : i % 3 === 1 ? 3 : 5;
      const v = bankPoint(side, z, ledge);
      outcrop(
        v.x,
        v.y + 0.8,
        z,
        3.6 + Math.cos(seed),
        4.2 + Math.sin(seed),
        4.1 + ledge * 0.5,
        seed,
      );
    }
    const lip = waterfallLip(side);
    outcrop(lip.x + side * 3.5, lip.y - 0.35, lip.z, 3.9, 4.8, 6.8, side * 2);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  // Duplicate boundary vertices keep the UV repeat and share a normal with the next section.
  for (const first of bankStarts) {
    for (let ledge = 0; ledge < ledges; ledge++) {
      const a = (first + ledge) * 3;
      const b = a + steps * ledges * 3;
      const normal = Vector3.FromArray(normals, a)
        .addInPlace(Vector3.FromArray(normals, b))
        .normalize();
      normal.toArray(normals, a);
      normal.toArray(normals, b);
    }
  }
  const data = new VertexData();
  Object.assign(data, { positions, indices, normals, uvs, colors });
  const bank = new Mesh('sunlit canyon banks', scene);
  data.applyToMesh(bank);
  const material = raidMaterial(scene, 'weathered canyon walls', '#efe4cf');
  material.diffuseTexture = new Texture(arenaEnvironment('canyon-rock.webp'), scene);
  material.specularColor = new Color3(0.04, 0.04, 0.03);
  bank.material = material;
  bank.isPickable = false;
  return bank;
}

function bridgeStonework(scene: Scene) {
  const material = raidMaterial(scene, 'rust sandstone', '#bba18c');
  const stoneTexture = new Texture(arenaTexture('rock_pitted_mossy_diff_1k.webp'), scene);
  material.diffuseTexture = stoneTexture;
  addStoneRelief(material, arenaTexture('rock_pitted_mossy_nor_gl_512.webp'));
  const box = VertexData.CreateBox({ size: 1 });
  const throughIndices = Array.from(box.indices!).filter(
    (index) => Math.abs(box.normals![index * 3 + 2]!) < 0.5,
  );
  let positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [],
    uvs: number[] = [];
  // Build masonry directly into a single buffer per structure. Tapered blocks make splayed
  // capitals; a difference in end heights carries the moulding up into each pedestal.
  function stone(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    shade: number,
    taper = 1,
    rise = 0,
    openEnds = false,
  ) {
    const first = positions.length / 3;
    for (let i = 0; i < box.positions!.length; i += 3) {
      const scale = box.positions![i + 1]! > 0 ? taper : 1;
      const px = x + box.positions![i]! * w * scale;
      const pz = z + box.positions![i + 2]! * d * scale;
      const py = y + box.positions![i + 1]! * h + box.positions![i + 2]! * rise;
      positions.push(px, py, pz);
      const alongX = Math.abs(box.normals![i]!) > 0.5;
      const horizontal = Math.abs(box.normals![i + 1]!) > 0.5;
      uvs.push((alongX ? pz : px) / 3.2, (horizontal ? pz : py) / 3.2);
      colors.push(shade, shade, shade, 1);
    }
    for (const i of openEnds ? throughIndices : box.indices!) indices.push(first + i);
  }
  function finish(name: string) {
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const data = new VertexData();
    Object.assign(data, { positions, indices, normals, uvs, colors });
    const result = new Mesh(name, scene);
    data.applyToMesh(result);
    result.material = material;
    result.isPickable = false;
    positions = [];
    indices = [];
    colors = [];
    uvs = [];
    return result;
  }
  const stops = [
    [0, 0],
    [3.45, 0],
    [4.75, 0.35],
    [7.25, 0.35],
    [8.55, 0],
    [12, 0],
  ] as const;
  for (const side of [-1, 1]) {
    const x = side * (halfRoad + RAID_PARAPET.centreOffset);
    stone(x, -0.48, 0, 1.05, 1.7, spanLength, 0.72, 1, 0, true);
    stone(x, 0.22, 0, 1.15, 0.29, spanLength, 0.88, 0.91, 0, true);
    for (let bay = 0; bay < 6; bay++) {
      const start = -spanLength / 2 + bay * 12;
      for (let i = 1; i < stops.length; i++) {
        const [from, low] = stops[i - 1]!,
          [to, high] = stops[i]!;
        const z = start + (from + to) / 2;
        const level = (low + high) / 2,
          rise = high - low,
          length = to - from;
        stone(x, 0.52 + level, z, 0.81, 0.64, length, 0.78, 1, rise, true);
        stone(x, 0.83 + level, z, 0.96, 0.13, length, 0.98, 1, rise, true);
        stone(x, 0.94 + level, z, 0.85, 0.095, length, 0.9, 1, rise, true);
      }
      const z = start + 6;
      stone(x, 0.72, z, 1.29, 1.44, 1.52, 0.89, 0.88);
      stone(x, 1.15, z, 1.37, 0.2, 1.56, 0.75, 1.1);
      stone(x, 1.43, z, 1.22, 0.36, 1.48, 0.94, 1.2);
      stone(x, 1.64, z, RAID_PARAPET.postCapWidth, 0.13, 1.89, 0.8);
      stone(x, 2.06, z, 1.49, 0.71, 1.82, 0.96);
      stone(x, 2.44, z, 1.54, 0.07, 1.87, 1);
    }
  }
  const rails = finish('moulded stone parapets');
  for (const side of [-1, 1]) {
    stone(side * 5, 3.1, 0, 1.65, 6.2, 2.8, 0.84);
    stone(side * 5, 5.85, 0, 1.75, 0.78, 2.86, 0.9, 1.4);
  }
  stone(0, 6.57, 0, 12.6, 0.84, 2.65, 0.86);
  stone(0, 7.05, 0, 13, 0.15, 2.91, 0.97);
  return { rails, gate: finish('distant canyon gate') };
}

function canyonFalls(scene: Scene) {
  const water = raidMaterial(scene, 'sunlit falling water', '#e4f4fa');
  water.disableLighting = true;
  const streaks = new DynamicTexture('waterfall streaks', { width: 128, height: 256 }, scene, true);
  const context = streaks.getContext();
  const pixels = context.getImageData(0, 0, 128, 256);
  // Tileable value noise lets ribbons of foam split and rejoin as the sheet descends.
  function noise(x: number, v: number, frequency: number) {
    const iy = Math.floor(v * frequency),
      ix = Math.floor(x);
    const sx = x - ix,
      sy = v * frequency - iy;
    const tx = sx * sx * (3 - 2 * sx),
      ty = sy * sy * (3 - 2 * sy);
    function sample(column: number, row: number) {
      const seed = Math.sin(column * 127.1 + (row % frequency) * 311.7) * 43758.5453;
      return seed - Math.floor(seed);
    }
    const a = sample(ix, iy),
      b = sample(ix + 1, iy);
    const c = sample(ix, iy + 1),
      d = sample(ix + 1, iy + 1);
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }
  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 128; x++) {
      const u = x / 127;
      const eddy = noise(u * 5, v, 9);
      const flow = u + 0.16 * (eddy - 0.5);
      const stream = noise(flow * 11, v, 8);
      const spray = noise(flow * 31, v, 24);
      const foam = Math.max(0, Math.min(1, (0.61 * stream + 0.39 * spray - 0.38) * 3.2));
      const edge = Math.max(0, Math.min(1, (0.5 - Math.abs(u - 0.5)) * 14 - 1.6 * eddy));
      const breakup = Math.max(0, Math.min(1, (stream + 0.48 * spray - 0.27) * 2.6));
      const i = (y * 128 + x) * 4;
      pixels.data.set(
        [179 + 76 * foam, 197 + 58 * foam, 199 + 56 * foam, edge * breakup * (158 + 97 * foam)],
        i,
      );
    }
  }
  context.putImageData(pixels, 0, 0);
  streaks.update();
  streaks.hasAlpha = true;
  streaks.wrapU = Texture.CLAMP_ADDRESSMODE;
  streaks.wrapV = Texture.WRAP_ADDRESSMODE;
  streaks.vScale = 1.4;
  water.emissiveTexture = streaks;
  water.diffuseTexture = streaks;
  water.useAlphaFromDiffuseTexture = true;
  water.backFaceCulling = false;
  const sheets: Mesh[] = [];
  for (const side of [-1, 1]) {
    const lip = waterfallLip(side);
    // A broader broken sheet from the main shelf, with one thinner stream in the adjacent cleft.
    for (const strand of [0, 1]) {
      const halfWidth = strand ? 0.55 : side < 0 ? 3.2 : 2.1;
      const z = lip.z + (strand ? side * 4.7 : 0);
      const top = lip.y - (strand ? 1.28 : 0);
      const profile = [
        [0.65, 0, 0.72],
        [-0.37, -0.48, 0.94],
        [-0.9, -1.6, 1],
        [-1.03, -top * 0.65, 1.04],
        [-1.5, -top - 4, 1.13],
      ] as const;
      const edges = [-1, -0.5, 0, 0.5, 1].map((edge) =>
        Curve3.CreateCatmullRomSpline(
          profile.map(
            ([offset, drop, width]) =>
              new Vector3(
                lip.x +
                  side *
                    (offset +
                      (strand ? 0.8 : 0) -
                      edge * halfWidth * 0.42 +
                      Math.sin(edge * 5 + side) * 0.12),
                top + drop,
                z + edge * width * halfWidth,
              ),
          ),
          3,
        ).getPoints(),
      );
      const sheet = MeshBuilder.CreateRibbon(
        'falling stream',
        { pathArray: edges, invertUV: true },
        scene,
      );
      sheet.material = water;
      sheets.push(sheet);
    }
  }
  const falls = Mesh.MergeMeshes(sheets, true)!;
  falls.name = 'canyon waterfalls';
  falls.isPickable = false;
  return { falls, streaks };
}

/** The paving under the formation: rows of the boss grid, centred on a grid row. */
function causeway(scene: Scene) {
  const { depth } = RAID_ELECTRIC_GRID;
  const length = roadRows * depth;
  const ground = MeshBuilder.CreateGround(
    'raid causeway',
    { width: RAID_ROAD_WIDTH, height: length },
    scene,
  );
  const road = raidMaterial(scene, 'warm flagstone paving', '#c0997e');
  const paving = new Texture(arenaTexture('cobblestone_floor_001_diff_1k.webp'), scene);
  road.diffuseTexture = paving;
  addStoneRelief(road, arenaTexture('cobblestone_floor_001_nor_gl_512.webp'));
  const repeat = RAID_ARENA_SCENERY.pavingRepeat;
  scaleUvs(ground, RAID_ROAD_WIDTH / repeat, length / repeat);
  ground.material = road;
  return ground;
}

/** Faint joints between the boss grid's cells, as a tiled texture over the paving. */
function pavementJoints(scene: Scene) {
  const { columns, depth } = RAID_ELECTRIC_GRID;
  const length = roadRows * depth;
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  // One cell: a groove centred on each edge, wide enough to survive the smaller mip levels.
  const line = 3;
  const edge = (at: number) => at < line || at >= size - line;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const on = edge(x) || edge(y);
      pixels.set([0x59, 0x4a, 0x36, on ? Math.round(255 * 0.24) : 0], (y * size + x) * 4);
    }
  const texture = RawTexture.CreateRGBATexture(pixels, size, size, scene, true, false);
  texture.hasAlpha = true;
  // One cell of the texture repeats over the whole grid.
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  const material = new StandardMaterial('pavement joint lines', scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  const plane = MeshBuilder.CreateGround(
    'pavement joints',
    { width: RAID_ROAD_WIDTH, height: length },
    scene,
  );
  plane.position.y = 0.012;
  plane.bakeCurrentTransformIntoVertices();
  // A cell edge falls on every column and on every grid row.
  scaleUvs(plane, columns, roadRows);
  plane.material = material;
  return plane;
}

/** The painted mountain pass beyond the gate, and the shaft of light over it. */
function horizon(scene: Scene) {
  const sky = new Texture(arenaEnvironment('canyon-horizon.webp'), scene);
  sky.wrapU = sky.wrapV = Texture.CLAMP_ADDRESSMODE;
  const mountains = new StandardMaterial('sunlit mountain pass', scene);
  mountains.disableLighting = true;
  mountains.emissiveTexture = sky;
  const panorama = MeshBuilder.CreatePlane(
    'distant canyon walls',
    { width: 520, height: 140 },
    scene,
  );
  // Extend the outermost sky pixels past wide viewports without stretching the central valley.
  const uScale = 520 / 176;
  const vScale = 140 / 63;
  scaleUvs(panorama, uScale, vScale, (1 - uScale) / 2, (1 - vScale) / 2);
  panorama.position.set(0, 12, 97);
  panorama.material = mountains;

  const profile = new Uint8Array(64 * 4);
  for (let i = 0; i < 64; i++) {
    const distance = Math.abs((2 * i) / 63 - 1);
    profile.set([255, 255, 255, Math.round(160 * (1 - distance) ** 1.8)], i * 4);
  }
  const light = RawTexture.CreateRGBATexture(
    profile,
    64,
    1,
    scene,
    false,
    false,
    Texture.BILINEAR_SAMPLINGMODE,
  );
  light.hasAlpha = true;
  light.wrapU = Texture.CLAMP_ADDRESSMODE;
  const beacon = new StandardMaterial('gate beacon', scene);
  beacon.diffuseTexture = light;
  beacon.useAlphaFromDiffuseTexture = true;
  beacon.emissiveColor = new Color3(0.76, 0.93, 1);
  beacon.disableLighting = true;
  const shaft = MeshBuilder.CreatePlane(
    'light over the stone gate',
    { width: 3, height: 80 },
    scene,
  );
  shaft.position.set(0, 40, 78);
  shaft.material = beacon;
  return [panorama, shaft];
}

/** Every model of the course, by the file it is baked to. */
export function raidArenaPieces(scene: Scene): Record<string, Mesh[]> {
  const { rails, gate } = bridgeStonework(scene);
  const { falls, streaks } = canyonFalls(scene);
  // The sheet's streaks repeat 1.4 times down the fall.
  scaleUvs(falls, 1, streaks.vScale);
  streaks.vScale = 1;
  return {
    'raid-rails': [rails],
    'raid-banks': [canyonBank(scene)],
    'raid-falls': [falls],
    'raid-gate': [gate],
    'raid-horizon': horizon(scene),
    'raid-causeway': [causeway(scene)],
    'raid-joints': [pavementJoints(scene)],
  };
}
