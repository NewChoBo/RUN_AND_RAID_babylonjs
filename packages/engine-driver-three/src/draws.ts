import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Line,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NormalBlending,
  OctahedronGeometry,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Object3D,
  type Scene,
} from 'three';
import type {
  BarDraw,
  BeamDraw,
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
  SpriteDraw,
} from '@run-and-raid/engine-core/contract/frame.ts';
import type { LightPattern } from '@run-and-raid/engine-core/fx.ts';
import { barPainter } from '@run-and-raid/engine-core/runtime/bar-painter.ts';
import {
  createLightMaskPixels,
  lightRoughnessLevel,
} from '@run-and-raid/engine-core/runtime/light-mask.ts';
import { threeX, threeYaw } from './game-coordinates.ts';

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

const shellVertex = `varying vec3 vNormal; varying vec3 vView;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-view.xyz);
  gl_Position = projectionMatrix * view;
}`;
const shellFragment = `uniform vec3 color; uniform float opacity; varying vec3 vNormal; varying vec3 vView;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.0);
  gl_FragColor = vec4(color, opacity * (0.05 + rim));
}`;

/**
 * Pools for every drawing primitive of the contract. Ground marks, sprites and beams are unlit
 * and never write depth; shapes are lit like the rest of the scene unless their surface says
 * otherwise.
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
  const masks = new Map<string, DataTexture>();
  function mask(pattern: LightPattern, roughness = 0) {
    const key = pattern + '/' + lightRoughnessLevel(roughness);
    let made = masks.get(key);
    if (!made) {
      const { size, pixels } = createLightMaskPixels(pattern, roughness);
      made = own(new DataTexture(pixels, size, size));
      made.needsUpdate = true;
      masks.set(key, made);
    }
    return made;
  }
  // A patterned disc is the square around its radius, shaped by the light mask.
  const squareGeometry = own(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
  const lights = pool(scene, () => ({ object: new Mesh(squareGeometry, flat()) }));
  const spriteMaterial = () => own(new SpriteMaterial({ transparent: true, depthWrite: false }));
  const sprites = pool(scene, () => ({ object: new Sprite(spriteMaterial()) }));
  const lightSprites = pool(scene, () => ({ object: new Sprite(spriteMaterial()) }));
  const glow = () => own(new MeshBasicMaterial({ transparent: true, depthWrite: false }));
  const beamGeometry = own(new CylinderGeometry(0.5, 0.5, 1, 6));
  const beams = pool(scene, () => ({ object: new Mesh(beamGeometry, glow()) }));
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
    octahedron: own(new OctahedronGeometry(0.5)),
  };
  const shapeNames = Object.keys(shapeGeometries) as Shape[];
  const perShape = <T extends Pooled>(make: (shape: Shape) => T) =>
    Object.fromEntries(
      shapeNames.map((shape) => [shape, pool(scene, () => make(shape))]),
    ) as Record<Shape, ReturnType<typeof pool<T>>>;
  const shapes = perShape((shape) => ({
    object: new Mesh(shapeGeometries[shape], own(new MeshLambertMaterial({ side: DoubleSide }))),
  }));
  const flatShapes = perShape((shape) => ({
    object: new Mesh(shapeGeometries[shape], glow()),
  }));
  const shells = perShape((shape) => ({
    object: new Mesh(
      shapeGeometries[shape],
      own(
        new ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: { color: { value: new Color() }, opacity: { value: 0 } },
          vertexShader: shellVertex,
          fragmentShader: shellFragment,
        }),
      ),
    ),
  }));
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
    const { object } = (from === discs && ink.pattern ? lights : from).take();
    object.position.set(threeX(center.x), center.y, center.z);
    object.scale.setScalar(radius);
    if (from === discs && ink.pattern) object.material.map = mask(ink.pattern, ink.roughness);
    paint(object.material, ink);
  }

  function sprite({ center, width, height, rotation, ink }: SpriteDraw) {
    const { object } = (ink.pattern ? lightSprites : sprites).take();
    if (ink.pattern) object.material.map = mask(ink.pattern, ink.roughness);
    object.material.rotation = rotation;
    object.position.set(threeX(center.x), center.y, center.z);
    object.scale.set(width, height, 1);
    paint(object.material, ink);
  }

  const up = new Vector3(0, 1, 0);
  const along = new Vector3();
  function beam({ from, to, width, ink }: BeamDraw) {
    along.set(threeX(to.x) - threeX(from.x), to.y - from.y, to.z - from.z);
    const length = along.length();
    if (length < 0.001) return;
    const { object } = beams.take();
    object.position.set(
      (threeX(from.x) + threeX(to.x)) / 2,
      (from.y + to.y) / 2,
      (from.z + to.z) / 2,
    );
    object.scale.set(width, length, width);
    object.quaternion.setFromUnitVectors(up, along.multiplyScalar(1 / length));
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

  function polyline({ points, offsets, closed, width, ink }: PolylineDraw) {
    if (points.length < 2) return;
    const count = points.length + (closed ? 1 : 0);
    const point = (index: number) => points[index % points.length]!;
    if (width <= 0 && !offsets) {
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
      const offset = offsets?.[index % points.length];
      if (offset) return [threeX(x + sign * offset.x), y + sign * offset.y, z + sign * offset.z];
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

  function shape({ shape: kind, center, size, yaw, pitch, roll, surface, ink }: ShapeDraw) {
    const from = surface === 'shell' ? shells : surface === 'flat' ? flatShapes : shapes;
    const { object } = from[kind].take();
    object.position.set(threeX(center.x), center.y, center.z);
    // Mirroring X turns yaw and roll the other way and leaves pitch as it is.
    object.rotation.set(pitch ?? 0, threeYaw(yaw), -(roll ?? 0), 'YXZ');
    object.scale.set(size.x, size.y, size.z);
    const { material } = object;
    if (material instanceof ShaderMaterial) {
      material.uniforms.color!.value.set(ink.color);
      material.uniforms.opacity!.value = ink.opacity;
      material.blending = ink.blend === 'add' ? AdditiveBlending : NormalBlending;
      return;
    }
    paint(material, ink);
    if (material instanceof MeshLambertMaterial) {
      material.transparent = ink.opacity < 1;
      material.depthWrite = ink.opacity >= 1;
    }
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
      else if (item.kind === 'sprite') sprite(item);
      else if (item.kind === 'beam') beam(item);
      else bar(item);
    },
    /** Hide what this frame did not draw. */
    finish() {
      for (const used of [
        rings,
        hairlines,
        discs,
        lights,
        sprites,
        lightSprites,
        beams,
        sectors,
        lines,
        ribbons,
        bars,
        blobs,
      ])
        used.finish();
      for (const group of [shapes, flatShapes, shells])
        for (const used of Object.values(group)) used.finish();
    },
  };
}
