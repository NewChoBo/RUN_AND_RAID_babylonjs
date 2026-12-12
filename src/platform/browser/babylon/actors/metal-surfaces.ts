import { arenaEnvironment } from '#content/terrain/texture-url.ts';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { MetalMode } from '@run-and-raid/engine-core/contract/options.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import type { HeroMaterial } from './hero-hand.ts';

const finishes = {
  steel: { specular: '#bfdbf0', power: 48 },
  bronze: { specular: '#f4cb8b', power: 38 },
  gem: { specular: '#faf3e6', power: 78 },
} as const;
export type MetalSurface = keyof typeof finishes;

interface SurfaceLighting {
  metals: MetalMode;
  reflection: Texture | null;
}
const lighting = new WeakMap<Scene, SurfaceLighting>();
interface Surface {
  finish: MetalSurface;
  originalSpecular: Color3;
  originalPower: number;
}
const surfaces = new WeakMap<StandardMaterial, Surface>();

function applyFinish(material: StandardMaterial, surface: Surface, state: SurfaceLighting) {
  if (state.metals === 'plain') {
    material.specularColor = surface.originalSpecular;
    material.specularPower = surface.originalPower;
    material.reflectionTexture = null;
    return;
  }
  const finish = finishes[surface.finish];
  material.specularColor = Color3.FromHexString(finish.specular).scale(
    state.metals === 'reflective' ? 0.84 : 0.62,
  );
  material.specularPower = finish.power;
  if (state.metals === 'reflective' && !state.reflection) {
    // Reuse the distant canyon artwork as a static environment. No extra scene render.
    const texture = new Texture(arenaEnvironment('canyon-horizon.webp'), material.getScene());
    texture.coordinatesMode = Texture.EQUIRECTANGULAR_MODE;
    texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    texture.level = 0.18;
    state.reflection = texture;
  }
  material.reflectionTexture = state.metals === 'reflective' ? state.reflection : null;
}

/**
 * A material for a part a hero wields. A part of steel, bronze or gem shines as the metals
 * setting asks once `setSurfaceMetals` has run for its scene.
 */
export const metalMaterial: HeroMaterial = (scene, name, hex, glow = 0, finish) => {
  const material = effectMaterial(scene, name, hex, glow);
  if (!finish) return material;
  const surface = {
    finish,
    originalSpecular: material.specularColor,
    originalPower: material.specularPower,
  };
  surfaces.set(material, surface);
  const state = lighting.get(scene);
  if (state) applyFinish(material, surface, state);
  return material;
};

/** Give every metal part of a scene the finish the metals setting asks for. */
export function setSurfaceMetals(scene: Scene, metals: MetalMode) {
  const state = lighting.get(scene) ?? { metals: 'plain', reflection: null };
  if (state.metals === metals) return;
  state.metals = metals;
  lighting.set(scene, state);
  for (const material of scene.materials) {
    if (!(material instanceof StandardMaterial)) continue;
    const surface = surfaces.get(material);
    if (surface) applyFinish(material, surface, state);
  }
  if (metals !== 'reflective') {
    state.reflection?.dispose();
    state.reflection = null;
  }
}
