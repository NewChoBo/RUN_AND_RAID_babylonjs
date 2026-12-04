import type { AbstractMesh } from '@babylonjs/core';
import { HERO_RIG_SCALE, HERO_BODY_SCALE } from './hero-appearance.ts';

// Workshop scenes measured 30.34 m and 17.21 m at the body mesh.
// Keep their provisional battle sizes until an original gameplay reference is available.
const workshopScale = new Map([
  ['goblin/default', 1 / 50],
  ['shaman/default', 1 / 10],
]);

/** How much a Player GLB is scaled so one authored metre occupies one course metre. */
export const sourceModelScale = (outfitId?: string) => workshopScale.get(outfitId ?? '') ?? 1;

/** Place a detached Player GLB so one authored metre occupies one course metre. */
export function placeSourceModel(root: AbstractMesh, outfitId?: string) {
  root.scaling.scaleInPlace(sourceModelScale(outfitId) / (HERO_RIG_SCALE * HERO_BODY_SCALE));
  const { min, max } = root.getHierarchyBoundingVectors(true);
  root.position.y -= min.y;
  return max.subtract(min);
}
