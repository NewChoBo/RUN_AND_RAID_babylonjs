import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { heroSourceScale } from '#content/characters/catalogs/hero-scale.ts';
import { HERO_RIG_SCALE, HERO_BODY_SCALE } from './hero-appearance.ts';

/** Place a detached Player GLB so one authored metre occupies one course metre. */
export function placeSourceModel(root: AbstractMesh, outfitId?: string) {
  root.scaling.scaleInPlace(heroSourceScale(outfitId) / (HERO_RIG_SCALE * HERO_BODY_SCALE));
  const { min, max } = root.getHierarchyBoundingVectors(true);
  root.position.y -= min.y;
  return max.subtract(min);
}
