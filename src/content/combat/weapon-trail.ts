import type { WeaponTrailStyle } from './hero-fx/types.ts';

/** The ways a model holds the weapon whose trail is drawn. */
export type WeaponHold = 'bipedBlade';

/**
 * The weapon trails a hero picks from, by how its model holds the weapon. A hero takes one whole
 * and names the skills or phases whose swings leave it.
 */
export const weaponTrails = {
  /**
   * A blade carried by the prop bone of a Biped rig, pointing along the bone's Z axis. The trail
   * starts a fifth of the way up the blade and is steel.
   */
  bipedBlade: { bones: ['Bip001 Prop1'], axis: 'z', innerFraction: 0.22, ink: 'steel' },
} as const satisfies Readonly<Record<WeaponHold, WeaponTrailStyle>>;
