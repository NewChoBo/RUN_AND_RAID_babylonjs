export const heroBodyScale = 0.75;
export const heroModelScale = 1.6;
export const heroRigScale = 0.8 * heroModelScale;

// Workshop scenes measured 30.34 m and 17.21 m at the body mesh.
// Keep their provisional battle sizes until an original gameplay reference is available.
const workshopScale = new Map([
  ['goblin/default', 1 / 50],
  ['shaman/default', 1 / 10],
]);

/** How much a Player GLB is scaled so one authored metre occupies one course metre. */
export const heroSourceScale = (outfitId?: string) => workshopScale.get(outfitId ?? '') ?? 1;
