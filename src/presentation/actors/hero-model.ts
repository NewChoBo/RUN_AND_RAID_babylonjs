import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import {
  heroBodyScale,
  heroRigScale,
  heroSourceScale,
} from '#content/characters/catalogs/hero-scale.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { weaponTrailEdges } from '../combat/effects/motion/weapon-trail.ts';
import { heroLegMask, LEGS_MASK } from './hero-rig.ts';

/** The `ModelSpec.finish` key for a hero model: its materials, rig and stand-in equipment. */
export const HERO_MODEL_FINISH = 'hero';

/** Parameters of the `HERO_MODEL_FINISH` step. */
export interface HeroModelFinish {
  readonly hero: HeroId;
  readonly outfit: string | null;
  /** Whether the model carries its own materials and weapons. */
  readonly authored: boolean;
}

/** Where the host found a hero's model. */
export interface HeroModelSource {
  readonly url: string;
  readonly outfitId?: string;
  readonly authored: boolean;
  /** The take a model without a `run` clip loops while moving. */
  readonly loop?: string;
  /** The takes the model is authored to play. Every take when absent. */
  readonly clips?: readonly string[];
}

/**
 * A hero model for a stage: its size, clip names, leg mask, finish and the weapons whose swings
 * leave a trail. A `fitted` model shows one authored metre as one metre; otherwise it is the size
 * of the shared hero rig.
 */
export function heroModelSpec(
  id: string,
  hero: HeroId,
  source: HeroModelSource,
  { fitted = true, instances = 1 }: { fitted?: boolean; instances?: number } = {},
): ModelSpec {
  const finish: HeroModelFinish = {
    hero,
    outfit: source.outfitId ?? null,
    authored: source.authored,
  };
  const edges = weaponTrailEdges(hero);
  return {
    id,
    url: source.url,
    asset: hero,
    scale: heroSourceScale(source.outfitId) * (fitted ? 1 : heroBodyScale * heroRigScale),
    ...(source.clips && { takes: source.clips }),
    // Earlier models exported the death take as `fall`.
    aliases: { death: 'fall', ...(source.loop && source.loop !== 'run' && { run: source.loop }) },
    masks: { [LEGS_MASK]: heroLegMask },
    ...(instances > 1 && { instances }),
    finish: { key: HERO_MODEL_FINISH, params: { ...finish } },
    ...(edges && { edges }),
  };
}
