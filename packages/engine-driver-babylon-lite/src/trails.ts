import {
  addToScene,
  createMeshFromData,
  createStandardMaterial,
  createTexture2DFromPixels,
  enableStandardVertexColors,
  setMeshVisible,
  setStandardOpacityTexture,
  updateMeshGeometryCapacity,
  type EngineContext,
  type Mesh,
  type SceneContext,
  type StandardMaterialProps,
  type Texture2D,
} from '@babylonjs/lite';
import type { TrailDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import { bonePoints } from '@run-and-raid/engine-core/rig/bone-space.ts';
import type { Mat4 } from '@run-and-raid/engine-core/rig/matrix.ts';
import { createBrushMaskPixels } from '@run-and-raid/engine-core/runtime/brush-mask.ts';
import { lightRoughnessLevel } from '@run-and-raid/engine-core/runtime/light-mask.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { srgbRgb } from './colors.ts';

interface Strip {
  readonly mesh: Mesh;
  readonly material: StandardMaterialProps;
  shown: boolean;
  /** The brush level its opacity texture holds. */
  brush?: number;
}

/** The colour of a ramp at `across`, from 0 at its first pixel's left to 1 at its last's right. */
function rampAt({ width, rgba }: NonNullable<TrailDraw['ramp']>, across: number) {
  // A bilinear sample with clamped edges, as the Babylon driver reads its ramp texture.
  const at = Math.max(0, Math.min(width - 1, across * width - 0.5));
  const from = Math.floor(at);
  const to = Math.min(width - 1, from + 1);
  const t = at - from;
  return [0, 1, 2, 3].map(
    (channel) =>
      (rgba[from * 4 + channel]! + (rgba[to * 4 + channel]! - rgba[from * 4 + channel]!) * t) / 255,
  ) as [number, number, number, number];
}

/**
 * Trails (`TrailDraw`): strips of light through their rows, newest first, with the live head on
 * the posed bone in front when the driver reaches it. Each row is a line of vertices from the
 * inner edge to the outer edge whose colours carry the edge colours and opacities; the brush mask
 * breaks the strip up through the opacity texture, with U along the stroke and V across it.
 *
 * Lite's Standard material has one opacity channel on the first UV set and no additive blending,
 * so two things differ from the Babylon driver. A colour ramp is baked into the vertex colours, a
 * column of vertices for each of its pixels, rather than read from a texture. And a strip with a
 * ramp, which Babylon adds onto what lies behind it, blends over it as the others do: it shows
 * the same colours, a little less bright over a lit background.
 */
export function createTrailPool(
  engine: EngineContext,
  scene: SceneContext,
  bone: (node: number, name: string) => Mat4 | undefined,
) {
  // Strips carry their colour and opacity in their vertices.
  enableStandardVertexColors();
  const brushes = new Map<number, Texture2D>();
  function brush(level: number) {
    let made = brushes.get(level);
    if (!made) {
      const { width, height, pixels } = createBrushMaskPixels(level);
      made = createTexture2DFromPixels(engine, pixels, width, height, {
        addressModeU: 'repeat',
        addressModeV: 'clamp-to-edge',
        minFilter: 'linear',
        magFilter: 'linear',
      });
      brushes.set(level, made);
    }
    return made;
  }

  const strips: Strip[] = [];
  let used = 0;
  function create() {
    // A first strip of two rows, so the scene builds the pipeline of a coloured, brushed strip.
    const positions = new Float32Array(12);
    const normals = new Float32Array(12);
    const colors = new Float32Array(16);
    const uvs = new Float32Array(8);
    const indices = Uint32Array.of(0, 1, 2, 2, 1, 3);
    const mesh = createMeshFromData(
      engine,
      'trail',
      positions,
      normals,
      indices,
      uvs,
      undefined,
      undefined,
      colors,
    );
    mesh.hasVertexAlpha = true;
    const material = createStandardMaterial();
    material.backFaceCulling = false;
    material.disableLighting = true;
    material.specularColor = [0, 0, 0];
    material.emissiveColor = [1, 1, 1];
    setStandardOpacityTexture(material, brush(0));
    mesh.material = material;
    addToScene(scene, mesh);
    const strip: Strip = { mesh, material, shown: true, brush: 0 };
    strips.push(strip);
    return strip;
  }
  const seed = create();
  setMeshVisible(seed.mesh, false);
  seed.shown = false;

  function draw({ rows, head, ramp, roughness, ...look }: TrailDraw) {
    const sections: { inner: Vec3; outer: Vec3; alpha: number; along: number }[] = [];
    const world = head && bone(head.socket.node, head.socket.bone);
    if (head && world) {
      // The live edge of the posed bone, so the strip touches what leaves it.
      const [inner, outer] = bonePoints(world, [head.inner, head.outer]) as [Vec3, Vec3];
      sections.push({ inner, outer, alpha: head.alpha, along: head.along });
    }
    sections.push(...rows);
    if (sections.length < 2) return;

    const strip = strips[used] ?? create();
    used++;
    if (!strip.shown) {
      setMeshVisible(strip.mesh, true);
      strip.shown = true;
    }
    const level = lightRoughnessLevel(roughness);
    if (strip.brush !== level) {
      strip.brush = level;
      setStandardOpacityTexture(strip.material, brush(level));
    }

    // The strip stands at the middle of its rows, so the transparent sort finds it there.
    let [cx, cy, cz] = [0, 0, 0];
    for (const { inner, outer } of sections) {
      cx += inner.x + outer.x;
      cy += inner.y + outer.y;
      cz += inner.z + outer.z;
    }
    const count = sections.length * 2;
    [cx, cy, cz] = [cx / count, cy / count, cz / count];

    const columns = (ramp?.width ?? 1) + 1;
    const across = Array.from({ length: columns }, (_, column) => {
      const t = column / (columns - 1);
      const tint = ramp ? rampAt(ramp, t) : ([1, 1, 1, 1] as const);
      return { t, tint };
    });
    const inner = srgbRgb(look.innerColor);
    const outer = srgbRgb(look.outerColor);
    const vertices = sections.length * columns;
    const positions = new Float32Array(vertices * 3);
    const normals = new Float32Array(vertices * 3);
    const colors = new Float32Array(vertices * 4);
    const uvs = new Float32Array(vertices * 2);
    const indices = new Uint32Array((sections.length - 1) * (columns - 1) * 6);
    let vertex = 0;
    let index = 0;
    for (const [row, section] of sections.entries()) {
      for (const [column, { t, tint }] of across.entries()) {
        const { inner: a, outer: b } = section;
        positions.set(
          [a.x + (b.x - a.x) * t - cx, a.y + (b.y - a.y) * t - cy, a.z + (b.z - a.z) * t - cz],
          vertex * 3,
        );
        normals[vertex * 3 + 1] = 1;
        const opacity = look.innerOpacity + (look.outerOpacity - look.innerOpacity) * t;
        colors.set(
          [
            (inner[0] + (outer[0] - inner[0]) * t) * tint[0],
            (inner[1] + (outer[1] - inner[1]) * t) * tint[1],
            (inner[2] + (outer[2] - inner[2]) * t) * tint[2],
            opacity * section.alpha * tint[3],
          ],
          vertex * 4,
        );
        uvs.set([section.along, t], vertex * 2);
        if (row && column) {
          const [d, c] = [vertex, vertex - 1];
          const [b, a] = [vertex - columns, vertex - columns - 1];
          indices.set([a, b, c, c, b, d], index);
          index += 6;
        }
        vertex++;
      }
    }
    updateMeshGeometryCapacity(
      engine,
      strip.mesh,
      positions,
      normals,
      indices,
      uvs,
      undefined,
      undefined,
      colors,
    );
    strip.mesh.position.set(cx, cy, cz);
  }

  return {
    draw,
    /** Hide the strips this frame did not draw. */
    finish() {
      for (const strip of strips.slice(used))
        if (strip.shown) {
          setMeshVisible(strip.mesh, false);
          strip.shown = false;
        }
      used = 0;
    },
  };
}
