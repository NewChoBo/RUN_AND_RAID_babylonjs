import { arenaEnvironment } from '../../../../content/raid/catalogs/texture-url.ts';
import { Color3, StandardMaterial, Texture, type Scene } from '@babylonjs/core';
import type { GraphicsLevel } from '../../../browser/device/battle-settings.ts';

const finishes = {
  steel: { specular: '#bfdbf0', power: 48 },
  bronze: { specular: '#f4cb8b', power: 38 },
  gem: { specular: '#faf3e6', power: 78 },
} as const;
export type RaidSurface = keyof typeof finishes;

interface SurfaceLighting {
  quality: GraphicsLevel;
  reflection: Texture | null;
}
const lighting = new WeakMap<Scene, SurfaceLighting>();
interface Surface {
  finish: RaidSurface;
  originalSpecular: Color3;
  originalPower: number;
}
const surfaces = new WeakMap<StandardMaterial, Surface>();

function applyFinish(material: StandardMaterial, surface: Surface, state: SurfaceLighting) {
  if (state.quality === 'low') {
    material.specularColor = surface.originalSpecular;
    material.specularPower = surface.originalPower;
    material.reflectionTexture = null;
    return;
  }
  const finish = finishes[surface.finish];
  material.specularColor = Color3.FromHexString(finish.specular).scale(
    state.quality === 'high' ? 0.84 : 0.62,
  );
  material.specularPower = finish.power;
  if (state.quality === 'high' && !state.reflection) {
    // Reuse the distant canyon artwork as a static environment. No extra scene render.
    const texture = new Texture(arenaEnvironment('canyon-horizon.webp'), material.getScene());
    texture.coordinatesMode = Texture.EQUIRECTANGULAR_MODE;
    texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    texture.level = 0.18;
    state.reflection = texture;
  }
  material.reflectionTexture = state.quality === 'high' ? state.reflection : null;
}

export function registerRaidSurface(material: StandardMaterial, finish: RaidSurface) {
  const surface = {
    finish,
    originalSpecular: material.specularColor,
    originalPower: material.specularPower,
  };
  surfaces.set(material, surface);
  const state = lighting.get(material.getScene());
  if (state) applyFinish(material, surface, state);
}

export function setRaidSurfaceQuality(scene: Scene, quality: GraphicsLevel) {
  const state = lighting.get(scene) ?? { quality: 'low', reflection: null };
  if (state.quality === quality) return;
  state.quality = quality;
  lighting.set(scene, state);
  for (const material of scene.materials) {
    if (!(material instanceof StandardMaterial)) continue;
    const surface = surfaces.get(material);
    if (surface) applyFinish(material, surface, state);
  }
  if (quality !== 'high') {
    state.reflection?.dispose();
    state.reflection = null;
  }
}
