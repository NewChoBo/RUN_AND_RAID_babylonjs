import {
  Color3,
  Constants,
  Matrix,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Vector3,
  VertexBuffer,
  VertexData,
  type LinesMesh,
  type Scene,
} from '@babylonjs/core';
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
import type { SunShadows } from '../rendering/sun-shadows.ts';
import { createBarQuad } from './bar-quad.ts';

const ringSegments = 64;
const hairlineSegments = 96;
const sectorSegments = 32;
/** A ring is a tube this tall at most, however wide its band is. */
const ringRise = 0.065;

interface Pooled {
  readonly mesh: Mesh;
}

/** Meshes reused from frame to frame: the ones a frame does not take are disabled. */
function pool<T extends Pooled>(make: (index: number) => T) {
  const items: T[] = [];
  let used = 0;
  return {
    take() {
      const item = (items[used] ??= make(used));
      used++;
      item.mesh.setEnabled(true);
      return item;
    },
    finish() {
      for (let index = used; index < items.length; index++) items[index]!.mesh.setEnabled(false);
      used = 0;
    },
  };
}

type MeshPool<T extends Pooled = Pooled> = ReturnType<typeof pool<T>>;

/**
 * Pools for every drawing primitive of the contract. Ground marks are unlit; shapes are lit and
 * cast shadows. `pattern` and `roughness` are not drawn.
 */
export function createDrawPools(scene: Scene, shadows: SunShadows | undefined) {
  const pools: { finish(): void }[] = [];
  const pooled = <T extends Pooled>(make: (index: number) => T) => {
    const made = pool(make);
    pools.push(made);
    return made;
  };
  const hidden = <T extends Mesh>(mesh: T) => {
    mesh.isPickable = false;
    mesh.setEnabled(false);
    return mesh;
  };
  const glow = (name: string) => {
    const material = new StandardMaterial(name, scene);
    material.disableLighting = true;
    material.backFaceCulling = false;
    return material;
  };
  function paint(material: StandardMaterial, { color, opacity, blend }: Ink, washed = false) {
    material.emissiveColor = Color3.FromHexString(color);
    material.alpha = opacity;
    // A translucent wash lies over other marks without hiding them.
    material.disableDepthWrite = washed && opacity < 1;
    material.alphaMode = blend === 'add' ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE;
  }
  /** A copy of a hidden source mesh with its own unlit material. */
  const glowing = (source: Mesh, name: string) =>
    pooled((index) => {
      const mesh = hidden(source.clone(`${name} ${index}`));
      const material = glow(`${name} ink ${index}`);
      mesh.material = material;
      return { mesh, material };
    });

  // Rings of one band-to-radius ratio share a unit torus; the mesh scale gives the radius.
  const tori = new Map<number, ReturnType<typeof glowing>>();
  function torus(ratio: number) {
    let made = tori.get(ratio);
    if (!made) {
      const source = hidden(
        MeshBuilder.CreateTorus(
          'ring ' + ratio,
          { diameter: 2, thickness: ratio, tessellation: ringSegments },
          scene,
        ),
      );
      tori.set(ratio, (made = glowing(source, 'ring ' + ratio)));
    }
    return made;
  }
  const circle = hidden(
    MeshBuilder.CreateLines(
      'hairline ring',
      {
        points: Array.from({ length: hairlineSegments + 1 }, (_, index) => {
          const angle = (2 * Math.PI * index) / hairlineSegments;
          return new Vector3(Math.sin(angle), 0, Math.cos(angle));
        }),
      },
      scene,
    ),
  );
  const hairlines = pooled((index) => ({ mesh: hidden(circle.clone('hairline ring ' + index)) }));
  const discSource = hidden(
    MeshBuilder.CreateDisc('disc', { radius: 1, tessellation: ringSegments }, scene),
  );
  discSource.rotation.x = Math.PI / 2;
  const discs = glowing(discSource, 'disc');
  const blobSource = hidden(MeshBuilder.CreateDisc('blob', { radius: 1, tessellation: 18 }, scene));
  blobSource.rotation.x = Math.PI / 2;
  const blobs = glowing(blobSource, 'blob');
  const sectors = pooled((index) => {
    const mesh = hidden(new Mesh('sector ' + index, scene));
    const shape = new VertexData();
    shape.positions = Array.from<number>({ length: 3 * (sectorSegments + 2) }).fill(0);
    shape.indices = Array.from({ length: sectorSegments }, (_, segment) => [
      0,
      segment + 1,
      segment + 2,
    ]).flat();
    shape.applyToMesh(mesh, true);
    mesh.alwaysSelectAsActiveMesh = true;
    const material = glow('sector ink ' + index);
    mesh.material = material;
    return { mesh, material, halfAngle: Number.NaN };
  });
  // Babylon keeps the vertex count of a line or strip, so each length has its own pool.
  const lines = new Map<number, MeshPool<{ mesh: LinesMesh; points: Vector3[] }>>();
  const ribbons = new Map<
    number,
    MeshPool<{ mesh: Mesh; material: StandardMaterial; positions: number[] }>
  >();

  // Every shape fills a box one metre on each side, centred on its origin.
  const dome = MeshBuilder.CreateSphere('dome', { diameter: 1, segments: 12, slice: 0.5 }, scene);
  dome.bakeTransformIntoVertices(Matrix.Translation(0, -0.25, 0).multiply(Matrix.Scaling(1, 2, 1)));
  const shapeSources: Record<Shape, Mesh> = {
    box: MeshBuilder.CreateBox('box', { size: 1 }, scene),
    sphere: MeshBuilder.CreateSphere('sphere', { diameter: 1, segments: 12 }, scene),
    cylinder: MeshBuilder.CreateCylinder('cylinder', { height: 1, diameter: 1 }, scene),
    cone: MeshBuilder.CreateCylinder(
      'cone',
      { height: 1, diameterTop: 0, diameterBottom: 1 },
      scene,
    ),
    dome,
  };
  const shapePool = (shape: Shape) =>
    pooled((index) => {
      const mesh = hidden(shapeSources[shape].clone(`${shape} ${index}`));
      const material = new StandardMaterial(`${shape} surface ${index}`, scene);
      material.specularColor.setAll(0);
      mesh.material = material;
      shadows?.setShadowMeshes(mesh, [mesh]);
      return { mesh, material };
    });
  const shapes = {} as Record<Shape, ReturnType<typeof shapePool>>;
  for (const shape of Object.keys(shapeSources) as Shape[]) {
    hidden(shapeSources[shape]);
    shapes[shape] = shapePool(shape);
  }
  const bars = pooled((index) => {
    const quad = createBarQuad(scene, 'bar ' + index, { width: 1, height: 1 });
    return { ...quad, paint: barPainter(quad.context, quad.width, quad.height) };
  });

  function ring({ center, radius, thickness, ink }: RingDraw) {
    if (thickness === undefined) {
      const { mesh } = hairlines.take();
      mesh.position.set(center.x, center.y, center.z);
      mesh.scaling.set(radius, 1, radius);
      (mesh as LinesMesh).color = Color3.FromHexString(ink.color);
      (mesh as LinesMesh).alpha = ink.opacity;
      return;
    }
    const ratio = Math.round((1000 * thickness) / radius) / 1000;
    const { mesh, material } = torus(ratio).take();
    mesh.position.set(center.x, center.y, center.z);
    mesh.scaling.set(radius, Math.min(thickness, ringRise) / ratio, radius);
    paint(material, ink);
  }

  function disc({ kind, center, radius, ink }: DiscDraw | BlobDraw) {
    const { mesh, material } = (kind === 'disc' ? discs : blobs).take();
    mesh.position.set(center.x, center.y, center.z);
    mesh.scaling.set(radius, radius, 1);
    paint(material, ink, kind === 'disc');
  }

  function sector({ center, yaw, halfAngle, radius, ink }: SectorDraw) {
    const item = sectors.take();
    if (item.halfAngle !== halfAngle) {
      item.halfAngle = halfAngle;
      const positions = [0, 0, 0];
      for (let segment = 0; segment <= sectorSegments; segment++) {
        const angle = -halfAngle + (2 * halfAngle * segment) / sectorSegments;
        positions.push(Math.sin(angle), 0, Math.cos(angle));
      }
      item.mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
    }
    item.mesh.position.set(center.x, center.y, center.z);
    item.mesh.rotation.y = yaw;
    item.mesh.scaling.set(radius, 1, radius);
    paint(item.material, ink, true);
  }

  function polyline({ points, closed, width, ink }: PolylineDraw) {
    if (points.length < 2) return;
    const count = points.length + (closed ? 1 : 0);
    const point = (index: number) => points[index % points.length]!;
    if (width <= 0) {
      let sized = lines.get(count);
      if (!sized) {
        sized = pooled((index) => {
          const path = Array.from({ length: count }, () => new Vector3());
          const mesh = MeshBuilder.CreateLines(
            `line ${count} ${index}`,
            { points: path, updatable: true },
            scene,
          );
          mesh.alwaysSelectAsActiveMesh = true;
          return { mesh: hidden(mesh), points: path };
        });
        lines.set(count, sized);
      }
      const item = sized.take();
      for (let index = 0; index < count; index++) {
        const { x, y, z } = point(index);
        item.points[index]!.set(x, y, z);
      }
      MeshBuilder.CreateLines('', { points: item.points, instance: item.mesh });
      item.mesh.color = Color3.FromHexString(ink.color);
      item.mesh.alpha = ink.opacity;
      return;
    }
    // A wide line lies flat: each point spreads sideways along the ground.
    let sized = ribbons.get(count);
    if (!sized) {
      sized = pooled((index) => {
        const mesh = hidden(new Mesh(`ribbon ${count} ${index}`, scene));
        const shape = new VertexData();
        shape.positions = Array.from<number>({ length: 6 * count }).fill(0);
        shape.indices = Array.from({ length: count - 1 }, (_, segment) => {
          const at = 2 * segment;
          return [at, at + 1, at + 2, at + 1, at + 3, at + 2];
        }).flat();
        shape.applyToMesh(mesh, true);
        mesh.alwaysSelectAsActiveMesh = true;
        const material = glow(`ribbon ink ${count} ${index}`);
        mesh.material = material;
        return { mesh, material, positions: shape.positions as number[] };
      });
      ribbons.set(count, sized);
    }
    const item = sized.take();
    const neighbour = (index: number) =>
      closed
        ? point((index + points.length) % points.length)
        : point(Math.max(0, Math.min(points.length - 1, index)));
    for (let index = 0; index < count; index++) {
      const { x, y, z } = point(index);
      const before = neighbour(index - 1);
      const after = neighbour(index + 1);
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      const reach = width / 2 / (Math.hypot(dx, dz) || 1);
      item.positions.splice(
        6 * index,
        6,
        x + dz * reach,
        y,
        z - dx * reach,
        x - dz * reach,
        y,
        z + dx * reach,
      );
    }
    item.mesh.updateVerticesData(VertexBuffer.PositionKind, item.positions);
    paint(item.material, ink);
  }

  function shape({ shape: kind, center, size, yaw, ink }: ShapeDraw) {
    const { mesh, material } = shapes[kind].take();
    mesh.position.set(center.x, center.y, center.z);
    mesh.rotation.y = yaw;
    mesh.scaling.set(size.x, size.y, size.z);
    material.diffuseColor = Color3.FromHexString(ink.color);
    material.alpha = ink.opacity;
  }

  function bar(draw: BarDraw) {
    const item = bars.take();
    item.mesh.position.set(draw.anchor.x, draw.anchor.y, draw.anchor.z);
    item.mesh.scaling.set(draw.width, draw.thickness, 1);
    if (item.paint(draw)) item.texture.update();
  }

  return {
    draw(item: Exclude<Draw, CustomDraw>) {
      if (item.kind === 'ring') ring(item);
      else if (item.kind === 'disc') disc(item);
      else if (item.kind === 'blob') {
        // The shadow map already darkens the ground under an actor.
        if (!shadows?.active) disc(item);
      } else if (item.kind === 'sector') sector(item);
      else if (item.kind === 'polyline') polyline(item);
      else if (item.kind === 'shape') shape(item);
      else bar(item);
    },
    /** Hide what this frame did not draw. */
    finish() {
      for (const used of pools) used.finish();
    },
  };
}
