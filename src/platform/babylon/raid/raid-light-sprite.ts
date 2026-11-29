import {
  Color3,
  Constants,
  RawTexture,
  StandardMaterial,
  Texture,
  type Scene,
} from '@babylonjs/core';

type LightShape = 'halo' | 'glint' | 'haze' | 'mist' | 'status-spread';
const sceneLights = new WeakMap<
  Scene,
  Map<LightShape, { mask: RawTexture; materials: Map<string, StandardMaterial> }>
>();

function createMask(scene: Scene, shape: LightShape) {
  const size = shape === 'status-spread' ? 128 : 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = ((y + 0.5) * 2) / size - 1;
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) * 2) / size - 1;
      const r2 = u * u + v * v;
      const edge = Math.max(0, 1 - r2);
      let intensity = edge ** 3;
      if (shape === 'glint') {
        const rays = Math.exp(-125 * u * u) + Math.exp(-240 * v * v);
        intensity = edge ** 2 * Math.min(1, rays + 0.18 * edge ** 3);
      } else if (shape === 'haze') {
        const bend = u - 0.24 * Math.sin(4 * v + 0.6);
        intensity = edge ** 2 * Math.exp(-3 * bend * bend) * (0.8 + 0.2 * Math.sin(8 * u - 3 * v));
      } else if (shape === 'mist') {
        const curl = u + 0.34 * Math.sin(4.5 * v);
        const wisps = 0.69 + 0.19 * Math.sin(9 * curl + 4 * v) + 0.12 * Math.cos(13 * v);
        intensity = edge ** 2 * Math.exp(-1.8 * curl * curl) * wisps;
      } else if (shape === 'status-spread') {
        const radius = Math.sqrt(r2);
        const angle = Math.atan2(v, u);
        const length = 0.81 + 0.13 * Math.sin(7 * angle + 1.2);
        const ray = 0.5 + 0.5 * Math.cos(14 * angle + 0.75 * Math.sin(5 * angle) - radius);
        const falloff = Math.max(0, 1 - radius / length);
        // A dim core joins narrow, uneven streaks that feather out across the stone.
        intensity = Math.min(1, 0.27 * edge ** 5 + ray ** (3 + 8 * radius) * falloff ** 1.25);
      }
      const offset = (y * size + x) * 4;
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(255 * intensity);
    }
  }
  const mask = RawTexture.CreateRGBATexture(
    pixels,
    size,
    size,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  mask.hasAlpha = true;
  mask.wrapU = mask.wrapV = Texture.CLAMP_ADDRESSMODE;
  return mask;
}

/** Local soft light shared by casts, flying shots and impacts. Each mesh controls its own fade. */
export function raidLightMaterial(scene: Scene, color: string, shape: LightShape = 'halo') {
  let lights = sceneLights.get(scene);
  if (!lights) {
    lights = new Map();
    sceneLights.set(scene, lights);
  }
  let style = lights.get(shape);
  if (!style) {
    style = { mask: createMask(scene, shape), materials: new Map() };
    lights.set(shape, style);
  }
  let material = style.materials.get(color);
  if (material) return material;
  material = new StandardMaterial('raid light ' + shape + '/' + color, scene);
  material.diffuseTexture = style.mask;
  material.useAlphaFromDiffuseTexture = true;
  material.disableLighting = true;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.diffuseColor = Color3.Black();
  material.emissiveColor = Color3.FromHexString(color);
  material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  material.alphaMode = shape === 'mist' ? Constants.ALPHA_COMBINE : Constants.ALPHA_ADD;
  style.materials.set(color, material);
  return material;
}
