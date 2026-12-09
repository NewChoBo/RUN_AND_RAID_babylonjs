/** Convert remake-era flat health, damage and healing values to the original game's units. */
export const legacyHealthFactor = 8.7;

export function fromLegacyHealth(value: number) {
  return Math.round(value * legacyHealthFactor);
}
