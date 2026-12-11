import {
  Color3,
  Constants,
  FresnelParameters,
  Matrix,
  Mesh,
  MeshBuilder,
  RawTexture,
  StandardMaterial,
  Texture,
  Vector3,
  VertexBuffer,
  VertexData,
  type LinesMesh,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import type {
  BarDraw,
  BeamDraw,
  BlobDraw,
  DiscDraw,
  Draw,
  Ink,
  LabelDraw,
  PolylineDraw,
  RingDraw,
  SectorDraw,
  Shape,
  ShapeDraw,
  SpriteDraw,
  TrailDraw,
} from '@run-and-raid/engine-core/contract/frame.ts';
import type { TextureSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { LightPattern } from '@run-and-raid/engine-core/fx.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { barPainter } from '@run-and-raid/engine-core/runtime/bar-painter.ts';
import { labelQuad } from '@run-and-raid/engine-core/runtime/label-painter.ts';
import {
  createBarrierMaskPixels,
  type BarrierSurface,
} from '@run-and-raid/engine-core/runtime/barrier-mask.ts';
import { createBrushMaskPixels } from '@run-and-raid/engine-core/runtime/brush-mask.ts';
import {
  createLightMaskPixels,
  lightRoughnessLevel,
} from '@run-and-raid/engine-core/runtime/light-mask.ts';
import type { SunShadows } from './sun-shadows.ts';
import { createVeilSheet } from './veil.ts';
import { createBarQuad } from './bar-quad.ts';
import { createLabelQuad } from './label-quad.ts';

const ringSegments = 64;
/** Trail strips are made in steps of this many rows, so a longer trail takes a larger strip. */
const trailRowStep = 16;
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

/** An octahedron with flat faces that fills a box one metre on each side. */
function octahedron(scene: Scene) {
  const corners = [
    [0.5, 0, 0],
    [-0.5, 0, 0],
    [0, 0.5, 0],
    [0, -0.5, 0],
    [0, 0, 0.5],
    [0, 0, -0.5],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const x of [0, 1])
    for (const y of [2, 3])
      for (const z of [4, 5]) {
        const face = [corners[x]!, corners[y]!, corners[z]!];
        const out = face[0]![0]! * face[1]![1]! * face[2]![2]! > 0 ? [0, 1, 2] : [0, 2, 1];
        const at = positions.length / 3;
        for (const corner of face) {
          positions.push(...corner);
          normals.push(2 * face[0]![0]!, 2 * face[1]![1]!, 2 * face[2]![2]!);
        }
        indices.push(...out.map((corner) => at + corner));
      }
  const shape = new VertexData();
  shape.positions = positions;
  shape.normals = normals.map((value) => value / Math.sqrt(3));
  shape.indices = indices;
  const mesh = new Mesh('octahedron', scene);
  shape.applyToMesh(mesh);
  return mesh;
}

/**
 * Pools for every drawing primitive of the contract. Ground marks, sprites and beams are unlit;
 * shapes are lit and cast shadows unless their surface says otherwise.
 */
/** The thinnest band a ring keeps, as a share of its radius. */
const thinnestRing = 0.005;
/** Neighbouring band shares on the ladder differ by this factor. */
const ringRatioStep = Math.log(1.12);

/**
 * The band-to-radius share a ring is drawn with: the nearest rung of a fixed ladder. A ring that
 * grows every frame then reuses a few tori instead of making one for each new share, and a band
 * too thin for its radius keeps the thinnest rung instead of dividing by zero.
 */
/** The mean of some points. */
function centroid(points: readonly Vec3[]): Vec3 {
  let [x, y, z] = [0, 0, 0];
  for (const point of points) [x, y, z] = [x + point.x, y + point.y, z + point.z];
  return { x: x / points.length, y: y / points.length, z: z / points.length };
}

export function ringRatio(share: number) {
  const clamped = Math.min(1, Math.max(thinnestRing, Number.isFinite(share) ? share : 1));
  const rung = Math.round(Math.log(clamped / thinnestRing) / ringRatioStep);
  return Math.min(1, Math.round(1e6 * thinnestRing * Math.exp(rung * ringRatioStep)) / 1e6);
}

export function createDrawPools(
  scene: Scene,
  shadows: SunShadows | undefined,
  contactEnabled = () => false,
  /** The bone a socketed shape hangs on, if the node shows a model that has it. */
  bone: (node: number, name: string) => TransformNode | undefined = () => undefined,
) {
  const pools: { finish(): void }[] = [];
  const veil = createVeilSheet(scene);
  pools.push(veil);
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
  const masks = new Map<string, RawTexture>();
  function mask(pattern: LightPattern, roughness = 0) {
    const key = pattern + '/' + lightRoughnessLevel(roughness);
    let made = masks.get(key);
    if (!made) {
      const { size, pixels } = createLightMaskPixels(pattern, roughness);
      made = RawTexture.CreateRGBATexture(
        pixels,
        size,
        size,
        scene,
        true,
        false,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      made.hasAlpha = true;
      made.wrapU = made.wrapV = Texture.CLAMP_ADDRESSMODE;
      masks.set(key, made);
    }
    return made;
  }
  /**
   * The dry-brush stroke of a roughness, repeating along U and clamped across it, read through
   * the mesh's first UV set or, for a trail, its second.
   */
  const brushes = [new Map<number, RawTexture>(), new Map<number, RawTexture>()];
  function brush(roughness: number, uvSet: 0 | 1 = 0) {
    const level = lightRoughnessLevel(roughness);
    let made = brushes[uvSet]!.get(level);
    if (!made) {
      const { width, height, pixels } = createBrushMaskPixels(level);
      made = RawTexture.CreateRGBATexture(
        pixels,
        width,
        height,
        scene,
        true,
        false,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      // A ring far away is a few pixels wide: without smaller levels it would shimmer.
      made.anisotropicFilteringLevel = 8;
      made.hasAlpha = true;
      made.wrapU = Texture.WRAP_ADDRESSMODE;
      made.wrapV = Texture.CLAMP_ADDRESSMODE;
      made.coordinatesIndex = uvSet;
      brushes[uvSet]!.set(level, made);
    }
    return made;
  }
  const ramps = new Map<string, RawTexture>();
  /** The colour ramp a trail names, made once for its key. */
  function ramp({ key, width, rgba }: NonNullable<TrailDraw['ramp']>) {
    let made = ramps.get(key);
    if (!made) {
      made = RawTexture.CreateRGBATexture(
        Uint8Array.from(rgba),
        width,
        1,
        scene,
        false,
        false,
        Texture.BILINEAR_SAMPLINGMODE,
      );
      made.name = key + ' trail ramp';
      made.wrapU = Texture.CLAMP_ADDRESSMODE;
      made.hasAlpha = true;
      ramps.set(key, made);
    }
    return made;
  }
  const skinMasks = new Map<BarrierSurface, RawTexture>();
  /** The pattern of a shell's skin, repeating around U and clamped from its foot to its crown. */
  function skinMask(surface: BarrierSurface) {
    let made = skinMasks.get(surface);
    if (!made) {
      const { width, height, pixels } = createBarrierMaskPixels(surface);
      made = RawTexture.CreateRGBATexture(
        pixels,
        width,
        height,
        scene,
        true,
        false,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      made.hasAlpha = true;
      made.wrapU = Texture.WRAP_ADDRESSMODE;
      made.wrapV = Texture.CLAMP_ADDRESSMODE;
      skinMasks.set(surface, made);
    }
    return made;
  }
  /** The images inks can name, by `TextureSpec.id`. */
  const images = new Map<string, { texture: Texture; luminance: boolean }>();
  /** Load the images a stage or a match lists. One that fails leaves its inks on their pattern. */
  async function loadTextures(specs: readonly TextureSpec[]) {
    await Promise.all(
      specs.map(async ({ id, url, mask: kept }) => {
        if (images.has(id)) return;
        const texture = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
        texture.hasAlpha = true;
        texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
        // A painted particle keeps its light in its brightness, on an opaque black background.
        texture.getAlphaFromRGB = kept === 'luminance';
        images.set(id, { texture, luminance: kept === 'luminance' });
        await new Promise<void>((resolve) => {
          const started = Date.now();
          const settled = () =>
            texture.isReady() ||
            texture.loadingError ||
            scene.isDisposed ||
            Date.now() - started > 10_000
              ? resolve()
              : setTimeout(settled, 50);
          settled();
        });
      }),
    );
  }
  /**
   * Light the shape of a mask: the ink's colour where the mask is opaque. An image the ink names
   * shapes it instead once loaded: through its brightness, or as a picture tinted by the ink.
   */
  function shine(material: StandardMaterial, ink: Ink) {
    paint(material, ink);
    material.disableDepthWrite = true;
    const image = ink.texture ? images.get(ink.texture) : undefined;
    const ready = image && image.texture.isReady() && !image.texture.loadingError;
    const picture = ready && !image.luminance;
    material.opacityTexture = ready && image.luminance ? image.texture : null;
    material.linkEmissiveWithDiffuse = !!picture;
    material.diffuseColor.setAll(picture ? 1 : 0);
    material.diffuseTexture = picture
      ? image.texture
      : !ready && ink.pattern
        ? mask(ink.pattern, ink.roughness)
        : null;
    material.useAlphaFromDiffuseTexture = !!material.diffuseTexture;
  }
  const shining = (source: Mesh, name: string) =>
    pooled((index) => {
      const mesh = hidden(source.clone(`${name} ${index}`));
      const material = glow(`${name} ink ${index}`);
      material.diffuseColor = Color3.Black();
      material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
      mesh.material = material;
      return { mesh, material };
    });
  /** Made when a frame first draws it: most stages never use every primitive. */
  const lazily = <T>(make: () => T) => {
    let made: T | undefined;
    return () => (made ??= make());
  };
  // A patterned disc is the square around its radius, shaped by the light mask.
  const lightPlane = lazily(() => {
    const source = hidden(MeshBuilder.CreatePlane('light', { size: 2 }, scene));
    source.rotation.x = Math.PI / 2;
    return source;
  });
  const lights = lazily(() => shining(lightPlane(), 'light'));
  const contacts = lazily(() => shining(lightPlane(), 'foot contact'));
  const sprites = lazily(() => {
    const source = hidden(MeshBuilder.CreatePlane('sprite', { size: 1 }, scene));
    source.billboardMode = Mesh.BILLBOARDMODE_ALL;
    return shining(source, 'sprite');
  });
  const beams = lazily(() => {
    const source = hidden(
      MeshBuilder.CreateCylinder('beam', { height: 1, diameter: 1, tessellation: 6 }, scene),
    );
    return pooled((index) => {
      const mesh = hidden(source.clone('beam ' + index));
      const material = glow('beam ink ' + index);
      material.backFaceCulling = true;
      mesh.material = material;
      return { mesh, material };
    });
  });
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
    octahedron: octahedron(scene),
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
  const flatPool = (shape: Shape) =>
    pooled((index) => {
      const mesh = hidden(shapeSources[shape].clone(`flat ${shape} ${index}`));
      const material = glow(`flat ${shape} ink ${index}`);
      material.backFaceCulling = true;
      mesh.material = material;
      return { mesh, material };
    });
  const shellPool = (shape: Shape) =>
    pooled((index) => {
      const mesh = hidden(shapeSources[shape].clone(`${shape} shell ${index}`));
      const material = glow(`${shape} shell ink ${index}`);
      material.backFaceCulling = true;
      material.disableDepthWrite = true;
      material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
      // Nearly clear where it faces the viewer, so its outline reads as an edge.
      const fresnel = new FresnelParameters({
        leftColor: Color3.Black(),
        rightColor: Color3.Black(),
        power: 2,
      });
      material.opacityFresnelParameters = fresnel;
      mesh.material = material;
      return { mesh, material, fresnel };
    });
  /** A skin of patterned light, seen from inside and out. */
  const skinPool = (shape: Shape) =>
    pooled((index) => {
      const mesh = hidden(shapeSources[shape].clone(`${shape} skin ${index}`));
      const material = glow(`${shape} skin ink ${index}`);
      material.disableDepthWrite = true;
      mesh.material = material;
      return { mesh, material };
    });
  const shapes = {} as Record<Shape, ReturnType<typeof shapePool>>;
  const flatShapes = {} as Record<Shape, ReturnType<typeof flatPool>>;
  const shells = {} as Record<Shape, ReturnType<typeof shellPool>>;
  const skins = {} as Record<Shape, ReturnType<typeof skinPool>>;
  for (const shape of Object.keys(shapeSources) as Shape[]) {
    hidden(shapeSources[shape]);
    shapes[shape] = shapePool(shape);
    flatShapes[shape] = flatPool(shape);
    shells[shape] = shellPool(shape);
    skins[shape] = skinPool(shape);
  }
  /**
   * Strips of a fixed number of rows. Each row is two vertices, inner then outer. The first UV set
   * runs across the strip for the colour ramp; the second runs along the stroke for the brush mask.
   */
  const trailStrips = new Map<
    number,
    MeshPool<{
      mesh: Mesh;
      material: StandardMaterial;
      positions: Float32Array;
      colors: Float32Array;
      strokes: Float32Array;
    }>
  >();
  function trailStrip(rows: number) {
    let made = trailStrips.get(rows);
    if (!made) {
      made = pooled((index) => {
        const mesh = hidden(new Mesh(`trail ${rows} ${index}`, scene));
        const positions = new Float32Array(rows * 6);
        const colors = new Float32Array(rows * 8);
        const across = new Float32Array(rows * 4);
        const strokes = new Float32Array(rows * 4);
        const indices: number[] = [];
        for (let row = 0; row < rows; row++) {
          across[row * 4 + 2] = 1;
          strokes[row * 4 + 3] = 1;
          if (row) {
            const at = 2 * row;
            indices.push(at - 2, at - 1, at, at, at - 1, at + 1);
          }
        }
        const shape = new VertexData();
        shape.indices = indices;
        shape.positions = positions;
        shape.colors = colors;
        shape.uvs = across;
        shape.uvs2 = strokes;
        shape.applyToMesh(mesh, true);
        mesh.hasVertexAlpha = true;
        const material = glow(`trail ink ${rows} ${index}`);
        material.disableDepthWrite = true;
        material.emissiveColor = Color3.White();
        mesh.material = material;
        return { mesh, material, positions, colors, strokes };
      });
      trailStrips.set(rows, made);
    }
    return made;
  }

  function trail({ rows, head, ramp: colours, roughness, ...look }: TrailDraw) {
    const hook = head && bone(head.socket.node, head.socket.bone);
    const count = rows.length + (hook ? 1 : 0);
    if (count < 2) return;
    const { mesh, material, positions, colors, strokes } = trailStrip(
      Math.ceil(count / trailRowStep) * trailRowStep,
    ).take();
    const inner = Color3.FromHexString(look.innerColor);
    const outer = Color3.FromHexString(look.outerColor);
    const point = new Vector3();
    let row = 0;
    const lay = (from: Vec3, to: Vec3, alpha: number, along: number) => {
      positions.set([from.x, from.y, from.z, to.x, to.y, to.z], row * 6);
      colors.set(
        [
          inner.r,
          inner.g,
          inner.b,
          look.innerOpacity * alpha,
          outer.r,
          outer.g,
          outer.b,
          look.outerOpacity * alpha,
        ],
        row * 8,
      );
      strokes[row * 4] = strokes[row * 4 + 2] = along;
      row++;
    };
    if (hook && head) {
      // The live edge of the posed bone, so the strip touches what leaves it.
      const world = hook.computeWorldMatrix(true);
      const at = (local: Vec3) => {
        Vector3.TransformCoordinatesFromFloatsToRef(local.x, local.y, local.z, world, point);
        return { x: point.x, y: point.y, z: point.z };
      };
      lay(at(head.inner), at(head.outer), head.alpha, head.along);
    }
    for (const { inner: from, outer: to, alpha, along } of rows) lay(from, to, alpha, along);
    // Unused rows fold onto the last one, clear, so an old stroke cannot widen the mesh bounds.
    for (; row * 6 < positions.length; row++) {
      positions.copyWithin(row * 6, (row - 1) * 6, row * 6);
      colors[row * 8 + 3] = colors[row * 8 + 7] = 0;
    }
    mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
    mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
    mesh.updateVerticesData(VertexBuffer.UV2Kind, strokes);
    material.opacityTexture = brush(roughness, 1);
    material.diffuseTexture = colours ? ramp(colours) : null;
    material.useAlphaFromDiffuseTexture = !!colours;
    material.alphaMode = colours ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE;
  }

  const bars = pooled((index) => {
    const quad = createBarQuad(scene, 'bar ' + index, { width: 1, height: 1 });
    return { ...quad, paint: barPainter(quad.context, quad.width, quad.height) };
  });

  // Labels are made when a frame first shows one. Each keeps the words it last painted.
  const labels = lazily(() => pooled((index) => createLabelQuad(scene, 'label ' + index)));
  function label(draw: LabelDraw) {
    const item = labels().take();
    const { width, height, center } = labelQuad(draw);
    item.mesh.position.set(center.x, center.y, center.z);
    item.mesh.scaling.set(width, height, 1);
    if (item.paint(draw)) item.texture.update();
  }

  function ring({ center, radius, thickness, ink }: RingDraw) {
    if (thickness === undefined) {
      const { mesh } = hairlines.take();
      mesh.position.set(center.x, center.y, center.z);
      mesh.scaling.set(radius, 1, radius);
      (mesh as LinesMesh).color = Color3.FromHexString(ink.color);
      (mesh as LinesMesh).alpha = ink.opacity;
      return;
    }
    const ratio = ringRatio(thickness / radius);
    const { mesh, material } = torus(ratio).take();
    mesh.position.set(center.x, center.y, center.z);
    mesh.scaling.set(radius, Math.min(thickness, ringRise) / ratio, radius);
    paint(material, ink);
    // The torus's U runs once around the circle, so the stroke goes all the way round.
    const brushed = ink.roughness !== undefined;
    material.opacityTexture = brushed ? brush(ink.roughness!) : null;
    if (brushed) material.disableDepthWrite = true;
  }

  function disc(draw: DiscDraw | BlobDraw) {
    const { kind, center, radius, ink } = draw;
    // A patterned or textured disc is the square around its radius, shaped by its mask.
    const patterned = kind === 'disc' && (ink.pattern || ink.texture);
    const { mesh, material } = (patterned ? lights() : kind === 'disc' ? discs : blobs).take();
    mesh.position.set(center.x, center.y, center.z);
    // The plane lies flat by its X turn; the yaw turns it about the upright axis after that.
    mesh.rotation.y = (kind === 'disc' && draw.yaw) || 0;
    mesh.scaling.set(radius, radius, 1);
    if (patterned) shine(material, ink);
    else paint(material, ink, kind === 'disc');
  }

  function sprite({ center, width, height, rotation, ink }: SpriteDraw) {
    const { mesh, material } = sprites().take();
    mesh.position.set(center.x, center.y, center.z);
    mesh.scaling.set(width, height, 1);
    mesh.rotation.z = rotation;
    shine(material, ink);
  }

  function beam({ from, to, width, ink }: BeamDraw) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dy, dz);
    if (length < 0.001) return;
    const { mesh, material } = beams().take();
    mesh.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    mesh.scaling.set(width, length, width);
    // Tip the cylinder's axis from straight up toward where the beam points.
    mesh.rotation.set(Math.acos(dy / length), Math.atan2(dx, dz), 0);
    paint(material, ink);
    material.disableDepthWrite = true;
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

  function polyline({ points, offsets, closed, width, ink }: PolylineDraw) {
    if (points.length < 2) return;
    const count = points.length + (closed ? 1 : 0);
    const point = (index: number) => points[index % points.length]!;
    if (width <= 0 && !offsets) {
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
    // The ribbon stands at the middle of its points, so the transparent sort finds it there.
    const middle = centroid(points);
    item.mesh.position.set(middle.x, middle.y, middle.z);
    for (let index = 0; index < count; index++) {
      const { x: px, y: py, z: pz } = point(index);
      const [x, y, z] = [px - middle.x, py - middle.y, pz - middle.z];
      const before = neighbour(index - 1);
      const after = neighbour(index + 1);
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      const reach = width / 2 / (Math.hypot(dx, dz) || 1);
      const offset = offsets?.[index % points.length];
      const ox = offset?.x ?? dz * reach;
      const oy = offset?.y ?? 0;
      const oz = offset?.z ?? -dx * reach;
      item.positions.splice(6 * index, 6, x + ox, y + oy, z + oz, x - ox, y - oy, z - oz);
    }
    item.mesh.updateVerticesData(VertexBuffer.PositionKind, item.positions);
    paint(item.material, ink);
  }

  function shape({ shape: kind, center, size, yaw, pitch, roll, surface, ink, socket }: ShapeDraw) {
    const hook = socket && bone(socket.node, socket.bone);
    if (socket && !hook) return;
    const place = (mesh: Mesh) => {
      mesh.parent = hook ?? null;
      mesh.position.set(center.x, center.y, center.z);
      mesh.rotation.set(pitch ?? 0, yaw, roll ?? 0);
      mesh.scaling.set(size.x, size.y, size.z);
    };
    if (surface === 'shell') {
      const { mesh, material, fresnel } = shells[kind].take();
      place(mesh);
      paint(material, ink);
      material.alpha = ink.opacity * 0.05;
      material.disableDepthWrite = true;
      fresnel.leftColor.set(ink.opacity, ink.opacity, ink.opacity);
    } else if (surface === 'flat') {
      const { mesh, material } = flatShapes[kind].take();
      place(mesh);
      paint(material, ink);
      material.disableDepthWrite = true;
    } else if (surface && surface !== 'lit') {
      const { mesh, material } = skins[kind].take();
      place(mesh);
      paint(material, ink);
      material.disableDepthWrite = true;
      material.opacityTexture = skinMask(surface);
    } else {
      const { mesh, material } = shapes[kind].take();
      place(mesh);
      material.diffuseColor = Color3.FromHexString(ink.color);
      material.alpha = ink.opacity;
    }
  }

  function bar(draw: BarDraw) {
    const item = bars.take();
    item.mesh.position.set(draw.anchor.x, draw.anchor.y, draw.anchor.z);
    item.mesh.scaling.set(draw.width, draw.thickness, 1);
    if (item.paint(draw)) item.texture.update();
  }

  return {
    draw(item: Draw) {
      if (item.kind === 'ring') ring(item);
      else if (item.kind === 'disc') disc(item);
      else if (item.kind === 'blob') {
        if (!shadows?.active) disc(item);
        else if (item.contact && item.ink.opacity && contactEnabled()) {
          const { mesh, material } = contacts().take();
          mesh.position.set(item.center.x, item.center.y, item.center.z);
          mesh.scaling.set(item.radius, item.radius, 1);
          // Paint the contact before translucent targeting and skill marks.
          mesh.alphaIndex = -1;
          shine(material, {
            ...item.ink,
            pattern: 'halo',
            opacity: item.ink.opacity * item.contact,
          });
        }
      } else if (item.kind === 'sector') sector(item);
      else if (item.kind === 'polyline') polyline(item);
      else if (item.kind === 'shape') shape(item);
      else if (item.kind === 'sprite') sprite(item);
      else if (item.kind === 'beam') beam(item);
      else if (item.kind === 'veil') veil.draw(item);
      else if (item.kind === 'trail') trail(item);
      else if (item.kind === 'label') label(item);
      else bar(item);
    },
    /** Hide what this frame did not draw. */
    finish() {
      for (const used of pools) used.finish();
    },
    loadTextures,
    /**
     * Bake the light masks a match will use and make one of each primitive that is otherwise made
     * when a frame first draws it, inked the way frames ink it, so its shader can compile now.
     */
    warm(masks: readonly { readonly pattern: LightPattern; readonly roughness?: number }[]) {
      for (const { pattern, roughness } of masks) mask(pattern, roughness);
      const sample: Ink = { color: '#ffffff', opacity: 0.5, blend: 'add', ...masks[0] };
      // An image shapes its light through its brightness or as a tinted picture.
      const pictures = ['luminance', 'picture'].flatMap((kept) => {
        const found = [...images].find(([, image]) => image.luminance === (kept === 'luminance'));
        return found ? [found[0]] : [];
      });
      for (const made of [lights(), contacts(), sprites()]) {
        shine(made.take().material, { ...sample, pattern: sample.pattern ?? 'halo' });
        shine(made.take().material, { ...sample, pattern: undefined });
        for (const texture of pictures) shine(made.take().material, { ...sample, texture });
      }
      paint(beams().take().material, sample);
      // Every other primitive, opaque and translucent: a shader differs by the mesh's vertex
      // layout and by whether its ink blends, so each pairing is drawn once out of sight.
      const at = { x: 0, y: -500, z: 0 };
      const points = [at, { ...at, x: 1 }, { ...at, x: 2 }];
      const across = points.map(() => ({ x: 0, y: 0, z: 0.1 }));
      const size = { x: 1, y: 1, z: 1 };
      for (const opacity of [1, 0.5]) {
        const ink: Ink = { color: '#ffffff', opacity };
        ring({ kind: 'ring', center: at, radius: 1, ink });
        ring({ kind: 'ring', center: at, radius: 1, thickness: 0.1, ink });
        ring({
          kind: 'ring',
          center: at,
          radius: 1,
          thickness: 0.1,
          ink: { ...ink, roughness: 0.5 },
        });
        disc({ kind: 'disc', center: at, radius: 1, ink });
        disc({ kind: 'blob', center: at, radius: 1, ink });
        sector({ kind: 'sector', center: at, yaw: 0, halfAngle: 0.5, radius: 1, ink });
        polyline({ kind: 'polyline', points, closed: false, width: 0, ink });
        polyline({ kind: 'polyline', points, closed: false, width: 0.2, ink });
        polyline({ kind: 'polyline', points, offsets: across, closed: false, width: 0, ink });
        for (const kind of Object.keys(shapeSources) as Shape[])
          for (const surface of ['lit', 'flat', 'shell', 'ripple'] as const)
            shape({ kind: 'shape', shape: kind, center: at, size, yaw: 0, surface, ink });
      }
      // A trail with a colour ramp is a shader of its own.
      const rows = points.map((inner) => ({
        inner,
        outer: { ...inner, y: at.y + 1 },
        alpha: 1,
        along: 0,
      }));
      const white = { key: 'warm sample', width: 1, rgba: [255, 255, 255, 255] };
      for (const colours of [undefined, white])
        trail({
          kind: 'trail',
          rows,
          innerColor: '#ffffff',
          outerColor: '#ffffff',
          innerOpacity: 0.5,
          outerOpacity: 0.5,
          roughness: 0.75,
          ...(colours && { ramp: colours }),
        });
      label({ kind: 'label', anchor: at, size: 0.3, lines: [] });
      bar({
        kind: 'bar',
        anchor: at,
        width: 1,
        thickness: 0.1,
        hp: 1,
        barrier: 0,
        max: 1,
        ally: true,
      });
      // The samples stay shown, far below the ground, so the scene compiles them while it warms.
      // The first frame hides them.
    },
  };
}
