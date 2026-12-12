import {
  addToScene,
  composeMat4,
  createDynamicTexture,
  createMeshFromData,
  createStandardMaterial,
  createTexture2DFromPixels,
  markMaterialUboDirty,
  multiplyMat4,
  setMeshVisible,
  setStandardEmissiveTexture,
  setStandardOpacityTexture,
  updateDynamicTexture,
  updateMeshGeometryCapacity,
  type EngineContext,
  type Mat4,
  type Mesh,
  type SceneContext,
  type StandardMaterialProps,
  type Texture2D,
} from '@babylonjs/lite';
import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type {
  BarDraw,
  BeamDraw,
  Draw,
  Ink,
  LabelDraw,
  PolylineDraw,
  RingDraw,
  SectorDraw,
  Shape,
  ShapeDraw,
  SpriteDraw,
} from '@run-and-raid/engine-core/contract/frame.ts';
import type { TextureSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { LightPattern } from '@run-and-raid/engine-core/fx.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import {
  barrierSurfaces,
  createBarrierMaskPixels,
  type BarrierSurface,
} from '@run-and-raid/engine-core/runtime/barrier-mask.ts';
import { createBrushMaskPixels } from '@run-and-raid/engine-core/runtime/brush-mask.ts';
import {
  createLightMaskPixels,
  lightRoughnessLevel,
} from '@run-and-raid/engine-core/runtime/light-mask.ts';
import {
  labelCanvas,
  labelPainter,
  labelQuad,
} from '@run-and-raid/engine-core/runtime/label-painter.ts';
import { placeNode } from './bones.ts';
import { srgbRgb } from './colors.ts';
import { meterParts } from './meter.ts';
import {
  groundSquare,
  groundTriangles,
  screenSquare,
  shapeArrays,
  uvSphereArrays,
  type MeshArrays,
} from './geometry.ts';
import { setUpTo, setYawPitchRoll } from './rotation.ts';
import { createTrailPool } from './trails.ts';
import { createVeilSheet } from './veil.ts';

const ringSegments = 64;
const discSegments = 48;
const sectorSegments = 32;
/** Lite has no line primitive in this driver: a hairline is a ribbon this wide. */
const hairline = 0.04;
/** Lite has no rim shader here: a shell shows as a faint flat surface. */
const shellOpacity = 0.35;

interface Item {
  readonly mesh: Mesh;
  readonly material: StandardMaterialProps;
  shown: boolean;
  /** Unlit but drawn in the opaque pass: it ignores the ink's opacity. */
  readonly opaque: boolean;
  /** What the geometry was last built for, so an unchanged ring keeps its buffers. */
  built?: string;
  /** The ink last painted, so an unchanged colour skips the upload. */
  painted?: string;
}

const shapeNames: readonly Shape[] = ['box', 'sphere', 'cylinder', 'cone', 'dome', 'octahedron'];

/**
 * Pools for every drawing primitive of the contract. Ground marks, sprites and beams are unlit;
 * lit shapes take the stage lights. Every pool makes its first mesh before the scene registers,
 * so Lite builds the pipeline of each material it will need.
 */
/** The mean of some points. */
function centroid(points: readonly Vec3[]): Vec3 {
  let [x, y, z] = [0, 0, 0];
  for (const point of points) [x, y, z] = [x + point.x, y + point.y, z + point.z];
  return { x: x / points.length, y: y / points.length, z: z / points.length };
}

export function createDrawPools(
  engine: EngineContext,
  scene: SceneContext,
  document: Document,
  /** Where a bone of a shown node's model stands, for shapes and trails hung on it. */
  bone: (node: number, name: string) => Mat4 | undefined = () => undefined,
) {
  function material(lit: boolean, texture?: Texture2D, opaque = false) {
    const made = createStandardMaterial();
    made.backFaceCulling = false;
    made.specularColor = [0, 0, 0];
    if (!lit) made.disableLighting = true;
    made.alpha = lit || opaque ? 1 : 0.999;
    if (texture) setStandardOpacityTexture(made, texture);
    return made;
  }

  /** An opaque unlit pool writes depth, so its quads keep their order without sorting. */
  function pool(make: () => MeshArrays, lit = false, texture?: Texture2D, opaque = false) {
    const items: Item[] = [];
    let used = 0;
    function create() {
      const { positions, normals, indices, uvs } = make();
      const mesh = createMeshFromData(engine, 'draw', positions, normals, indices, uvs);
      const item: Item = { mesh, material: material(lit, texture, opaque), shown: true, opaque };
      mesh.material = item.material;
      addToScene(scene, mesh);
      items.push(item);
      return item;
    }
    // The seed stays hidden until a frame takes it.
    const seed = create();
    setMeshVisible(seed.mesh, false);
    seed.shown = false;
    return {
      take() {
        const item = items[used] ?? create();
        used++;
        if (!item.shown) {
          setMeshVisible(item.mesh, true);
          item.shown = true;
        }
        return item;
      },
      finish() {
        for (let index = used; index < items.length; index++) {
          const item = items[index]!;
          if (!item.shown) continue;
          setMeshVisible(item.mesh, false);
          item.shown = false;
        }
        used = 0;
      },
    };
  }
  type Pool = ReturnType<typeof pool>;

  /** Unlit inks paint the emissive colour, lit shapes the diffuse one. */
  function paint(item: Item, ink: Pick<Ink, 'color' | 'opacity'>, scale = 1) {
    // Unlit inks stay in the blended pass; lit shapes are opaque until they fade.
    const alpha = item.opaque
      ? 1
      : Math.min(item.material.disableLighting ? 0.999 : 1, ink.opacity * scale);
    const key = ink.color + alpha;
    if (item.painted === key) return;
    item.painted = key;
    const color = srgbRgb(ink.color);
    // Lite's unlit colour is emissive times diffuse, so diffuse stays white there.
    if (item.material.disableLighting) item.material.emissiveColor = color;
    else item.material.diffuseColor = color;
    item.material.alpha = alpha;
    markMaterialUboDirty(item.material);
  }

  function reshape(item: Item, key: string, arrays: () => MeshArrays) {
    if (item.built === key) return;
    item.built = key;
    const { positions, normals, indices, uvs } = arrays();
    updateMeshGeometryCapacity(engine, item.mesh, positions, normals, indices, uvs);
  }

  const disc = () => {
    const points: number[] = [];
    for (let segment = 0; segment < discSegments; segment++) {
      const a = (segment / discSegments) * 2 * Math.PI;
      const b = ((segment + 1) / discSegments) * 2 * Math.PI;
      points.push(0, 0, 0, Math.sin(a), 0, Math.cos(a), Math.sin(b), 0, Math.cos(b));
    }
    return groundTriangles(points);
  };
  const ringArrays = (inner: number, outer: number) => {
    const points: number[] = [];
    for (let segment = 0; segment < ringSegments; segment++) {
      const corners = [segment, segment + 1].flatMap((step) => {
        const angle = (step / ringSegments) * 2 * Math.PI;
        const [x, z] = [Math.sin(angle), Math.cos(angle)];
        return [
          [x * inner, 0, z * inner],
          [x * outer, 0, z * outer],
        ];
      });
      const [a, b, c, d] = corners as [number[], number[], number[], number[]];
      points.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
    return groundTriangles(points);
  };

  /** A band whose U runs once around the circle and whose V runs from its inner to its outer edge. */
  const strokeArrays = (inner: number, outer: number) => {
    const arrays = ringArrays(inner, outer);
    const { uvs } = arrays;
    // ringArrays lays each segment as inner a, outer b, inner c / outer b, outer d, inner c.
    for (let segment = 0; segment < ringSegments; segment++) {
      const from = segment / ringSegments;
      const to = (segment + 1) / ringSegments;
      uvs.set([from, 0, from, 1, to, 0, from, 1, to, 1, to, 0], segment * 12);
    }
    return arrays;
  };

  const rings = pool(() => ringArrays(0.98, 1));
  // One pool for each roughness level, each with its own stroke, made before the scene registers.
  const brushed = new Map(
    [0, 0.25, 0.5, 0.75, 1].map((level) => {
      const { width, height, pixels } = createBrushMaskPixels(level);
      const texture = createTexture2DFromPixels(engine, pixels, width, height);
      return [level, pool(() => strokeArrays(0.98, 1), false, texture)];
    }),
  );
  const discs = pool(disc);
  const sectors = pool(() => groundTriangles([0, 0, 0, 0, 0, 1, 1, 0, 1]));
  const ribbons = pool(() => groundTriangles([0, 0, 0, 0, 0, 1, 1, 0, 1]));
  const sprites = pool(screenSquare);
  const beams = pool(() => shapeArrays('cylinder'));
  const perShape = (lit: boolean) =>
    Object.fromEntries(
      shapeNames.map((shape) => [shape, pool(() => shapeArrays(shape), lit)]),
    ) as Record<Shape, Pool>;
  const shapes = perShape(true);
  const flatShapes = perShape(false);
  // A patterned skin wraps a sphere whose U runs around it; every shape wears it as one.
  const skins = Object.fromEntries(
    barrierSurfaces.map((surface) => {
      const { width, height, pixels } = createBarrierMaskPixels(surface);
      const texture = createTexture2DFromPixels(engine, pixels, width, height);
      return [surface, pool(() => uvSphereArrays(), false, texture)];
    }),
  ) as Record<BarrierSurface, Pool>;

  // Light masks shape a disc or a sprite through the opacity of their own pool.
  const masked = new Map<string, { ground: Pool; screen: Pool }>();
  function maskPools(pattern: LightPattern, roughness = 0) {
    const key = pattern + '/' + lightRoughnessLevel(roughness);
    let made = masked.get(key);
    if (!made) {
      const { size, pixels } = createLightMaskPixels(pattern, roughness);
      const texture = createTexture2DFromPixels(engine, pixels, size, size);
      made = {
        ground: pool(groundSquare, false, texture),
        screen: pool(screenSquare, false, texture),
      };
      masked.set(key, made);
    }
    return made;
  }

  /**
   * Images inks name shape a disc or a sprite through the opacity of their own pools, as masks
   * do. Lite colours a quad by its ink alone, so a picture's own colours are left out: its alpha
   * shapes it. A painted particle's brightness becomes its alpha.
   */
  const images = new Map<string, { ground: Pool; screen: Pool }>();
  async function loadTextures(specs: readonly TextureSpec[]) {
    await Promise.all(
      specs.map(async ({ id, url, mask }) => {
        if (images.has(id)) return;
        try {
          // An element decodes vector images too, which `createImageBitmap` refuses.
          const image = new Image();
          image.src = url;
          await image.decode();
          if (!image.width || !image.height) return;
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d', { willReadFrequently: true })!;
          // Row 0 of a texture is the bottom of the image.
          context.translate(0, image.height);
          context.scale(1, -1);
          context.drawImage(image, 0, 0);
          const { data } = context.getImageData(0, 0, image.width, image.height);
          const pixels = new Uint8Array(data.length);
          for (let index = 0; index < data.length; index += 4) {
            const shown =
              mask === 'luminance'
                ? Math.max(data[index]!, data[index + 1]!, data[index + 2]!)
                : data[index + 3]!;
            pixels.set([255, 255, 255, shown], index);
          }
          const texture = createTexture2DFromPixels(engine, pixels, image.width, image.height);
          images.set(id, {
            ground: pool(groundSquare, false, texture),
            screen: pool(screenSquare, false, texture),
          });
        } catch {
          // An image that cannot be read leaves its inks on their pattern.
        }
      }),
    );
  }
  /** The pools that shape a disc or a sprite of an ink: its image, its pattern or neither. */
  const shaped = (ink: Ink) =>
    (ink.texture && images.get(ink.texture)) ||
    (ink.pattern ? maskPools(ink.pattern, ink.roughness) : undefined);

  const softCanvas = document.createElement('canvas');
  softCanvas.width = softCanvas.height = 32;
  const softPaint = softCanvas.getContext('2d')!;
  const gradient = softPaint.createRadialGradient(16, 16, 3, 16, 16, 16);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(1, '#fff0');
  softPaint.fillStyle = gradient;
  softPaint.fillRect(0, 0, 32, 32);
  const soft = createDynamicTexture(engine, 32, 32);
  updateDynamicTexture(engine, soft, softCanvas);
  const blobs = pool(groundSquare, false, soft);
  const veil = createVeilSheet(engine, scene);
  const trails = createTrailPool(engine, scene, bone);

  // A health bar is a stack of flat quads, as the canvas meter paints it. Blended quads would be
  // sorted by their centres and cover one another, so the bar is opaque and stacks by depth.
  const barQuads = pool(screenSquare, false, undefined, true);
  function bar(draw: BarDraw) {
    for (const [layer, part] of meterParts(draw).entries()) {
      const item = barQuads.take();
      const [x0, y0, x1, y1] = part.rect;
      faceCamera(
        item,
        draw.anchor,
        draw.width * (x1 - x0),
        draw.thickness * (y1 - y0),
        0,
        draw.width * ((x0 + x1) / 2 - 0.5),
        draw.thickness * (0.5 - (y0 + y1) / 2),
        layer,
      );
      paint(item, { color: part.color, opacity: part.opacity });
    }
  }

  /**
   * Labels are quads with a canvas each, whose colours light them and whose alpha shapes them.
   * Each keeps the words it last painted. The first is made now, so the scene builds its pipeline.
   */
  const labelItems: {
    item: Item;
    canvas: HTMLCanvasElement;
    texture: ReturnType<typeof createDynamicTexture>;
    paint: ReturnType<typeof labelPainter>;
  }[] = [];
  let labelsUsed = 0;
  function makeLabel() {
    const canvas = document.createElement('canvas');
    canvas.width = labelCanvas.width;
    canvas.height = labelCanvas.height;
    // A canvas with no context yet cannot be copied into a texture. Row 0 of a texture is the
    // bottom of the image, so the words are painted upside down.
    const context = canvas.getContext('2d')!;
    context.setTransform(1, 0, 0, -1, 0, canvas.height);
    const paint = labelPainter(context);
    const texture = createDynamicTexture(engine, canvas.width, canvas.height);
    updateDynamicTexture(engine, texture, canvas);
    const made = material(false);
    made.emissiveColor = [0, 0, 0];
    setStandardEmissiveTexture(made, texture);
    setStandardOpacityTexture(made, texture);
    const { positions, normals, indices, uvs } = screenSquare();
    const mesh = createMeshFromData(engine, 'label', positions, normals, indices, uvs);
    mesh.material = made;
    addToScene(scene, mesh);
    setMeshVisible(mesh, false);
    const item: Item = { mesh, material: made, shown: false, opaque: false };
    const label = { item, canvas, texture, paint };
    labelItems.push(label);
    return label;
  }
  makeLabel();
  function label(draw: LabelDraw) {
    const made = labelItems[labelsUsed] ?? makeLabel();
    labelsUsed++;
    if (!made.item.shown) {
      setMeshVisible(made.item.mesh, true);
      made.item.shown = true;
    }
    const { width, height, center } = labelQuad(draw);
    faceCamera(made.item, center, width, height, 0);
    if (made.paint(draw)) updateDynamicTexture(engine, made.texture, made.canvas);
  }
  function finishLabels() {
    for (const { item } of labelItems.slice(labelsUsed))
      if (item.shown) {
        setMeshVisible(item.mesh, false);
        item.shown = false;
      }
    labelsUsed = 0;
  }

  let camera: CameraPose = { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } };
  /**
   * Turn a quad to face the camera at `center`, moved `right` and `up` in the screen plane and
   * `layer` steps toward the camera so stacked quads keep their order.
   */
  function faceCamera(
    item: Item,
    center: { x: number; y: number; z: number },
    width: number,
    height: number,
    rotation: number,
    right = 0,
    up = 0,
    layer = 0,
  ) {
    const dx = camera.look.x - camera.eye.x;
    const dy = camera.look.y - camera.eye.y;
    const dz = camera.look.z - camera.eye.z;
    const yaw = Math.atan2(dx, dz);
    const pitch = Math.atan2(-dy, Math.hypot(dx, dz));
    setYawPitchRoll(item.mesh.rotationQuaternion, yaw, pitch, -rotation);
    // The camera's right is level; its up tips back with the pitch.
    const [rx, rz] = [Math.cos(yaw), -Math.sin(yaw)];
    const [ux, uy, uz] = [
      -Math.sin(pitch) * Math.sin(yaw),
      Math.cos(pitch),
      -Math.sin(pitch) * Math.cos(yaw),
    ];
    const length = Math.hypot(dx, dy, dz) || 1;
    const toward = 0.02 * layer;
    item.mesh.position.set(
      center.x + right * rx + up * ux - (toward * dx) / length,
      center.y + up * uy - (toward * dy) / length,
      center.z + right * rz + up * uz - (toward * dz) / length,
    );
    item.mesh.scaling.set(width, height, 1);
  }

  function ring({ center, radius, thickness, ink }: RingDraw) {
    const stroke =
      thickness !== undefined && ink.roughness !== undefined
        ? brushed.get(lightRoughnessLevel(ink.roughness))
        : undefined;
    const item = (stroke ?? rings).take();
    const width = thickness ?? hairline;
    const inner = Math.max(0, radius - width / 2);
    const outer = radius + width / 2;
    reshape(item, `${inner}/${outer}`, () =>
      stroke ? strokeArrays(inner, outer) : ringArrays(inner, outer),
    );
    item.mesh.position.set(center.x, center.y, center.z);
    paint(item, ink);
  }

  function groundMark(
    center: { x: number; y: number; z: number },
    radius: number,
    ink: Ink,
    from: Pool,
    yaw = 0,
  ) {
    const item = from.take();
    item.mesh.position.set(center.x, center.y, center.z);
    setYawPitchRoll(item.mesh.rotationQuaternion, yaw);
    item.mesh.scaling.set(radius, 1, radius);
    paint(item, ink);
  }

  function sector({ center, yaw, halfAngle, radius, ink }: SectorDraw) {
    const item = sectors.take();
    reshape(item, `${yaw}/${halfAngle}/${radius}`, () => {
      const points: number[] = [];
      for (let segment = 0; segment < sectorSegments; segment++) {
        const a = yaw - halfAngle + (2 * halfAngle * segment) / sectorSegments;
        const b = yaw - halfAngle + (2 * halfAngle * (segment + 1)) / sectorSegments;
        points.push(
          0,
          0,
          0,
          Math.sin(a) * radius,
          0,
          Math.cos(a) * radius,
          Math.sin(b) * radius,
          0,
          Math.cos(b) * radius,
        );
      }
      return groundTriangles(points);
    });
    item.mesh.position.set(center.x, center.y, center.z);
    paint(item, ink);
  }

  function polyline({ points, offsets, closed, width, ink }: PolylineDraw) {
    if (points.length < 2) return;
    const count = points.length + (closed ? 1 : 0);
    const point = (index: number) => points[index % points.length]!;
    const spread = width > 0 ? width : hairline;
    const neighbour = (index: number) =>
      closed
        ? point((index + points.length) % points.length)
        : point(Math.max(0, Math.min(points.length - 1, index)));
    // The ribbon stands at the middle of its points, so the transparent sort finds it there.
    const middle = centroid(points);
    const side = (index: number, sign: number) => {
      const at = point(index);
      const [x, y, z] = [at.x - middle.x, at.y - middle.y, at.z - middle.z];
      const offset = offsets?.[index % points.length];
      if (offset) return [x + sign * offset.x, y + sign * offset.y, z + sign * offset.z];
      const before = neighbour(index - 1);
      const after = neighbour(index + 1);
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      const reach = (sign * spread) / 2 / (Math.hypot(dx, dz) || 1);
      return [x + dz * reach, y, z - dx * reach];
    };
    const triangles: number[] = [];
    for (let index = 0; index < count - 1; index++) {
      const corners = [side(index, 1), side(index, -1), side(index + 1, 1), side(index + 1, -1)];
      for (const corner of [0, 1, 2, 1, 3, 2]) triangles.push(...corners[corner]!);
    }
    const item = ribbons.take();
    item.built = undefined;
    const { positions, normals, indices, uvs } = groundTriangles(triangles);
    updateMeshGeometryCapacity(engine, item.mesh, positions, normals, indices, uvs);
    item.mesh.position.set(middle.x, middle.y, middle.z);
    paint(item, ink);
  }

  function shape(draw: ShapeDraw) {
    const { shape: kind, center, size, yaw, pitch, roll, surface, ink, socket } = draw;
    const hook = socket && bone(socket.node, socket.bone);
    if (socket && !hook) return;
    const item =
      surface === 'flat' || surface === 'shell'
        ? flatShapes[kind].take()
        : surface && surface !== 'lit'
          ? skins[surface].take()
          : shapes[kind].take();
    const turn = item.mesh.rotationQuaternion;
    setYawPitchRoll(turn, yaw, pitch, roll);
    if (hook) {
      // In the bone's space, as a child of the bone stands (`rig/bone-space.ts`). A bone's world
      // matrix mirrors the model (glTF is right-handed); the shapes are symmetric across their own
      // X, so the mirror is undone there rather than handed to Lite as a negative scale.
      const [a, b, c] = [hook[0]!, hook[1]!, hook[2]!];
      const [d, e, f] = [hook[4]!, hook[5]!, hook[6]!];
      const [g, h, i] = [hook[8]!, hook[9]!, hook[10]!];
      const mirror = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g) < 0;
      const local = composeMat4(
        center.x,
        center.y,
        center.z,
        turn.x,
        turn.y,
        turn.z,
        turn.w,
        mirror ? -size.x : size.x,
        size.y,
        size.z,
      );
      placeNode(item.mesh, multiplyMat4(hook, local));
    } else {
      item.mesh.position.set(center.x, center.y, center.z);
      item.mesh.scaling.set(size.x, size.y, size.z);
    }
    paint(item, ink, surface === 'shell' ? shellOpacity : 1);
  }

  function sprite({ center, width, height, rotation, ink }: SpriteDraw) {
    const item = (shaped(ink)?.screen ?? sprites).take();
    faceCamera(item, center, width, height, rotation);
    paint(item, ink);
  }

  function beam({ from, to, width, ink }: BeamDraw) {
    const [x, y, z] = [to.x - from.x, to.y - from.y, to.z - from.z];
    const length = Math.hypot(x, y, z);
    if (length < 0.001) return;
    const item = beams.take();
    item.mesh.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    item.mesh.scaling.set(width, length, width);
    setUpTo(item.mesh.rotationQuaternion, x / length, y / length, z / length);
    paint(item, ink);
  }

  return {
    loadTextures,
    /** The camera that sprites and bars of the next draws face. */
    begin(pose: CameraPose) {
      camera = pose;
    },
    draw(given: Draw) {
      // Lite plays no authored effects: it draws what stands in for them.
      for (const item of given.kind === 'effect' ? given.fallback : [given])
        if (item.kind === 'ring') ring(item);
        else if (item.kind === 'disc')
          groundMark(
            item.center,
            item.radius,
            item.ink,
            shaped(item.ink)?.ground ?? discs,
            item.yaw,
          );
        else if (item.kind === 'blob') groundMark(item.center, item.radius, item.ink, blobs);
        else if (item.kind === 'sector') sector(item);
        else if (item.kind === 'polyline') polyline(item);
        else if (item.kind === 'shape') shape(item);
        else if (item.kind === 'sprite') sprite(item);
        else if (item.kind === 'beam') beam(item);
        else if (item.kind === 'veil') veil.draw(item);
        else if (item.kind === 'trail') trails.draw(item);
        else if (item.kind === 'label') label(item);
        else bar(item);
    },
    /** Hide what this frame did not draw. */
    finish() {
      finishLabels();
      for (const used of [
        rings,
        ...brushed.values(),
        discs,
        sectors,
        ribbons,
        sprites,
        beams,
        blobs,
        barQuads,
        veil,
        trails,
      ])
        used.finish();
      for (const group of [shapes, flatShapes])
        for (const used of Object.values(group)) used.finish();
      for (const { ground, screen } of [...masked.values(), ...images.values()]) {
        ground.finish();
        screen.finish();
      }
    },
  };
}
