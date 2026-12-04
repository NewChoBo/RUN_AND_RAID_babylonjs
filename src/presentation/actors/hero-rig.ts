import type { BoneMask } from '@run-and-raid/engine-core/contract/stage.ts';

export const heroLegNode = /^(Bip001(?: Pelvis)?|Bip001 [LR] (Thigh|Calf|Foot|Toe0(Nub)?))$/;

/** The hips and legs a stride keeps moving under an upper-body take. */
export const heroLegMask: BoneMask = {
  pattern: heroLegNode.source,
  ancestors: { of: '^Bip001 [LR] Thigh$', while: '^Bip001(?:[ .]|$)' },
};
