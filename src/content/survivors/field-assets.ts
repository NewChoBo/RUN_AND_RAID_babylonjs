import { arenaTexture } from '../raid/catalogs/texture-url.ts';

export const survivalGroundTexture = arenaTexture('rock_pitted_mossy_diff_1k.webp');
export const survivalSlimeModel = {
  url: './assets/survivors/enemies/green-blob.glb',
  scale: 0.7,
} as const;

// Sizes and colours of the field's actors, in metres. Every renderer draws from these.
export const slimeHeadHeight = 1.5;

export const survivalHealthBars = {
  /** `lift` raises the hero's bar above the top of its model. */
  hero: { width: 1.48, thickness: 0.22, lift: 0.31 },
  enemy: { width: 1.1, thickness: 0.16 },
} as const;

/** Damage numbers start this far above the bar of the actor they belong to. */
export const survivalDamageNumberRise = 0.25;

const face = { diameter: 1.25, centre: 1.3, depthScale: 0.42 } as const;

export const survivalPracticeTarget = {
  stand: { height: 1.4, radius: 0.09, color: '#745233' },
  face: { ...face, color: '#d5a667', hitColor: '#ff7554' },
  /** Aim picks the face, not the stand under it. */
  box: {
    foot: face.centre - face.diameter / 2,
    head: face.centre + face.diameter / 2,
    halfWidth: face.diameter / 2,
    halfDepth: (face.diameter / 2) * face.depthScale,
  },
} as const;
