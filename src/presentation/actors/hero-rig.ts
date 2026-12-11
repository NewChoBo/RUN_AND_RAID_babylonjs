import type { BoneMask } from '@run-and-raid/engine-core/contract/stage.ts';

export const heroLegNode = /^(Bip001(?: Pelvis)?|Bip001 [LR] (Thigh|Calf|Foot|Toe0(Nub)?))$/;

/** The name of the hips-and-legs mask in a model's `ModelSpec.masks` and in its pose layers. */
export const LEGS_MASK = 'legs';

/** The hips and legs a stride keeps moving under an upper-body take. */
export const heroLegMask: BoneMask = {
  pattern: heroLegNode.source,
  ancestors: { of: '^Bip001 [LR] Thigh$', while: '^Bip001(?:[ .]|$)' },
};

/** The upper arms of a hero's skeleton, left then right: where its shoulders turn. */
export const heroShoulderBones = ['Bip001 L UpperArm', 'Bip001 R UpperArm'] as const;
