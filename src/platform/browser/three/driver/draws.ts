import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Line,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NormalBlending,
  PlaneGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Material,
  type Object3D,
  type Scene,
} from 'three';
import type {
  BarDraw,
  BlobDraw,
  CustomDraw,
  DiscDraw,
  Draw,
  Ink,
  PolylineDraw,
  RingDraw,
  SectorDraw,
  Shape,
  ShapeDraw,
} from '#engine-interface/contract/frame.ts';
import { barPainter } from '#engine-interface/runtime/bar-painter.ts';
import { threeX, threeYaw } from '../game-coordinates.ts';

const ringSegments = 64;
const hairlineSegments = 96;
const sectorSegments = 32;

interface Pooled {
  readonly object: Object3D;
}

/** Objects reused from frame to frame: the ones a frame does not take are hidden. */
function pool<T extends Pooled>(scene: Scene, make: () => T) {
  const items: T[] = [];
  let used = 0;
  return {
    take() {
      let item = items[used];
      if (!item) {
        item = make();
        items.push(item);
        scene.add(item.object);
      }
      used++;
      item.object.visible = true;
      return item;
    },
    finish() {
      for (let index = used; index < items.length; index++) items[index]!.object.visible = false;
      used = 0;
    },
  };
}

function paint(material: Material & { color: { set(color: string): unknown } }, ink: Ink) {
  material.color.set(ink.color);
  material.opacity = ink.opacity;
  material.blending = ink.blend === 'add' ? AdditiveBlending : NormalBlending;
}

/** Growable vertex positions. Three keeps a buffer's size, so growing replaces the geometry. */
function positions(holder: { geometry: BufferGeometry }, vertices: number) {
  const current = holder.geometry.getAttribute('position') as BufferAttribute | undefined;
  if (current && current.count >= vertices) return current;
  holder.geometry.dispose();
  const attribute = new BufferAttribute(new Float32Array(3 * Math.max(vertices, 8)), 3);
  holder.geometry = new BufferGeometry().setAttribute('position', attribute);
  return attribute;
}

/**
 * Pools for every drawing primitive of the contract. Ground marks are unlit and never write
 * depth; shapes are lit like the rest of the scene. `pattern` and `roughness` are not drawn.
 */
export function createDrawPools(scene: Scene, document: Document, signal: AbortSignal) {
  const owned = new Set<{ dispose(): void }>();
  const own = <T extends { dispose(): void }>(resource: T) => {
    owned.add(resource);
    return resource;
  };
  const flat = () =>
    own(new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide }));

  const rings = pool(scene, () => {
    const geometry = own(new BufferGeometry());
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(6 * (ringSegments + 1)), 3),
    );
    const index: number[] = [];
    for (let segment = 0; segment < ringSegments; segment++) {
      const at = 2 * segment;
      index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    }
    geometry.setIndex(index);
    const object = new Mesh(geometry, flat());
    return { object, inner: 0, outer: 0 };
  });
  const circle = own(new BufferGeometry());
  const circlePoints = new Float32Array(3 * hairlineSegments);
  for (let segment = 0; segment < hairlineSegments; segment++) {
    const angle = (segment / hairlineSegments) * 2 * Math.PI;
    circlePoints.set([Math.sin(angle), 0, Math.cos(angle)], 3 * segment);
  }
  circle.setAttribute('position', new BufferAttribute(circlePoints, 3));
  const lineMaterial = () => own(new LineBasicMaterial({ transparent: true, depthWrite: false }));
  const hairlines = pool(scene, () => ({ object: new LineLoop(circle, lineMaterial()) }));
  const discGeometry = own(new CircleGeometry(1, 48).rotateX(-Math.PI / 2));
  const discs = pool(scene, () => ({ object: new Mesh(discGeometry, flat()) }));
  const sectors = pool(scene, () => {
    const geometry = own(new BufferGeometry());
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(3 * (sectorSegments + 2)), 3),
    );
    const index: number[] = [];
    for (let segment = 0; segment < sectorSegments; segment++)
      index.push(0, segment + 1, segment + 2);
    geometry.setIndex(index);
    const object = new Mesh(geometry, flat());
    object.frustumCulled = false;
    return { object };
  });
  const lines = pool(scene, () => {
    const object = new Line(new BufferGeometry(), lineMaterial());
    object.frustumCulled = false;
    own({ dispose: () => object.geometry.dispose() });
    return { object };
  });
  const ribbons = pool(scene, () => {
    const object = new Mesh(new BufferGeometry(), flat());
    object.frustumCulled = false;
    own({ dispose: () => object.geometry.dispose() });
    return { object };
  });
  // Every shape fills a box one metre on each side, centred on its origin.
  const shapeGeometries: Record<Shape, BufferGeometry> = {
    box: own(new BoxGeometry(1, 1, 1)),
    sphere: own(new SphereGeometry(0.5, 24, 12)),
    cylinder: own(new CylinderGeometry(0.5, 0.5, 1, 24)),
    cone: own(new ConeGeometry(0.5, 1, 24)),
    dome: own(
      new SphereGeometry(0.5, 24, 8, 0, 2 * Math.PI, 0, Math.PI / 2)
        .translate(0, -0.25, 0)
        .scale(1, 2, 1),
    ),
  };
  const shapePool = (shape: Shape) =>
    pool(scene, () => ({
      object: new Mesh(shapeGeometries[shape], own(new MeshLambertMaterial({ side: DoubleSide }))),
    }));
  const shapes: Record<Shape, ReturnType<typeof shapePool>> = {
    box: shapePool('box'),
    sphere: shapePool('sphere'),
    cylinder: shapePool('cylinder'),
    cone: shapePool('cone'),
    dome: shapePool('dome'),
  };
  const bars = pool(scene, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 32;
    const texture = own(new CanvasTexture(canvas));
    texture.colorSpace = SRGBColorSpace;
    return {
      object: new Sprite(own(new SpriteMaterial({ map: texture, depthWrite: false }))),
      texture,
      paint: barPainter(canvas.getContext('2d')!, canvas.width, canvas.height),
    };
  });
  const softCanvas = document.createElement('canvas');
  softCanvas.width = softCanvas.height = 32;
  const softPaint = softCanvas.getContext('2d')!;
  const gradient = softPaint.createRadialGradient(16, 16, 3, 16, 16, 16);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(1, '#fff0');
  softPaint.fillStyle = gradient;
  softPaint.fillRect(0, 0, 32, 32);
  const soft = own(new CanvasTexture(softCanvas));
  const blobGeometry = own(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
  const blobs = pool(scene, () => {
    const material = flat();
    material.map = soft;
    return { object: new Mesh(blobGeometry, material) };
  });

  signal.addEventListener(
    'abort',
    () => {
      for (const resource of owned) resource.dispose();
    },
    { once: true },
  );

  function ring({ center, radius, thickness, ink }: RingDraw) {
    if (thickness === undefined) {
      const { object } = hairlines.take();
      object.position.set(threeX(center.x), center.y, center.z);
      object.scale.setScalar(radius);
      paint(object.material, ink);
      return;
    }
    const item = rings.take();
    const inner = Math.max(0, radius - thickness / 2);
    const outer = radius + thickness / 2;
    if (item.inner !== inner || item.outer !== outer) {
      item.inner = inner;
      item.outer = outer;
      const buffer = item.object.geometry.getAttribute('position');
      for (let segment = 0; segment <= ringSegments; segment++) {
        const angle = (segment / ringSegments) * 2 * Math.PI;
        const x = Math.sin(angle);
        const z = Math.cos(angle);
        buffer.setXYZ(2 * segment, x * inner, 0, z * inner);
        buffer.setXYZ(2 * segment + 1, x * outer, 0, z * outer);
      }
      buffer.needsUpdate = true;
      item.object.geometry.computeBoundingSphere();
    }
    item.object.position.set(threeX(center.x), center.y, center.z);
    paint(item.object.material, ink);
  }

  function disc({ center, radius, ink }: DiscDraw | BlobDraw, from: typeof discs | typeof blobs) {
    const { object } = from.take();
    object.position.set(threeX(center.x), center.y, center.z);
    object.scale.setScalar(radius);
    paint(object.material, ink);
  }

  function sector({ center, yaw, halfAngle, radius, ink }: SectorDraw) {
    const { object } = sectors.take();
    const buffer = object.geometry.getAttribute('position');
    buffer.setXYZ(0, threeX(center.x), center.y, center.z);
    for (let segment = 0; segment <= sectorSegments; segment++) {
      const angle = yaw - halfAngle + (2 * halfAngle * segment) / sectorSegments;
      buffer.setXYZ(
        segment + 1,
        threeX(center.x + Math.sin(angle) * radius),
        center.y,
        center.z + Math.cos(angle) * radius,
      );
    }
    buffer.needsUpdate = true;
    paint(object.material, ink);
  }

  function polyline({ points, closed, width, ink }: PolylineDraw) {
    if (points.length < 2) return;
    const count = points.length + (closed ? 1 : 0);
    const point = (index: number) => points[index % points.length]!;
    if (width <= 0) {
      const { object } = lines.take();
      const buffer = positions(object, count);
      for (let index = 0; index < count; index++) {
        const { x, y, z } = point(index);
        buffer.setXYZ(index, threeX(x), y, z);
      }
      buffer.needsUpdate = true;
      object.geometry.setDrawRange(0, count);
      paint(object.material, ink);
      return;
    }
    // A wide line lies flat: each point spreads sideways along the ground.
    const { object } = ribbons.take();
    const buffer = positions(object, 6 * (count - 1));
    const neighbour = (index: number) =>
      closed
        ? point((index + points.length) % points.length)
        : point(Math.max(0, Math.min(points.length - 1, index)));
    const side = (index: number, sign: number): [number, number, number] => {
      const { x, y, z } = point(index);
      const before = neighbour(index - 1);
      const after = neighbour(index + 1);
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      const reach = (sign * width) / 2 / (Math.hypot(dx, dz) || 1);
      return [threeX(x + dz * reach), y, z - dx * reach];
    };
    for (let index = 0; index < count - 1; index++) {
      const corners = [side(index, 1), side(index, -1), side(index + 1, 1), side(index + 1, -1)];
      for (const [vertex, corner] of [0, 1, 2, 1, 3, 2].entries())
        buffer.setXYZ(6 * index + vertex, ...corners[corner]!);
    }
    buffer.needsUpdate = true;
    object.geometry.setDrawRange(0, 6 * (count - 1));
    paint(object.material, ink);
  }

  function shape({ shape: kind, center, size, yaw, ink }: ShapeDraw) {
    const { object } = shapes[kind].take();
    object.position.set(threeX(center.x), center.y, center.z);
    object.rotation.y = threeYaw(yaw);
    object.scale.set(size.x, size.y, size.z);
    paint(object.material, ink);
    object.material.transparent = ink.opacity < 1;
    object.material.depthWrite = ink.opacity >= 1;
  }

  function bar(draw: BarDraw) {
    const item = bars.take();
    item.object.position.set(threeX(draw.anchor.x), draw.anchor.y, draw.anchor.z);
    item.object.scale.set(draw.width, draw.thickness, 1);
    if (item.paint(draw)) item.texture.needsUpdate = true;
  }

  return {
    draw(item: Exclude<Draw, CustomDraw>) {
      if (item.kind === 'ring') ring(item);
      else if (item.kind === 'disc') disc(item, discs);
      else if (item.kind === 'blob') disc(item, blobs);
      else if (item.kind === 'sector') sector(item);
      else if (item.kind === 'polyline') polyline(item);
      else if (item.kind === 'shape') shape(item);
      else bar(item);
    },
    /** Hide what this frame did not draw. */
    finish() {
      for (const used of [rings, hairlines, discs, sectors, lines, ribbons, bars, blobs])
        used.finish();
      for (const used of Object.values(shapes)) used.finish();
    },
  };
}
