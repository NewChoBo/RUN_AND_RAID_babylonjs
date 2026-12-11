import { combatAttackEffect, type CombatAttackVisual } from '#content/combat/attack-effects.ts';
import { heroEffectModels, heroFx } from '#content/combat/hero-fx/catalog.ts';
import { elementLooks } from '#content/combat/element-looks.ts';
import { heroKit, type HeroId, type HeroKit } from '#game/heroes/hero-id.ts';
import type { WarmSpec } from '@run-and-raid/engine-core/contract/driver.ts';
import type { TextureSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { combatParticle } from '#content/combat/asset-paths.ts';
import { healingSpark } from './status/healing.ts';
import { silenceIcon } from './status/status-marks.ts';
import { hitTextures } from './hit-draws.ts';
import { lightPatterns, type LightPattern } from '@run-and-raid/engine-core/fx.ts';

/** One player of a match: the hero and the outfit id it wears, such as `hof/western`. */
export interface CombatFxSeat {
  readonly hero: HeroId;
  readonly outfit?: string | null;
}

/** A light a match will draw: its colour, and the mask its pattern and roughness bake. */
export type PreloadLight = {
  readonly color: string;
  readonly pattern: LightPattern;
  readonly roughness: number;
};

/** The attack looks of one hero kit in a match. */
export type PreloadKit = {
  readonly hero: HeroKit;
  readonly visuals: readonly CombatAttackVisual[];
};

/**
 * Everything the effects of a match's heroes load or bake, so a renderer can make it ready while
 * the loading screen shows instead of on the first cast. It holds only JSON values, so it can be
 * handed to any driver.
 */
export type CombatFxPreload = {
  /** The heroes that play, for what they wear in a fight. */
  readonly heroes: readonly HeroId[];
  readonly kits: readonly PreloadKit[];
  readonly lights: readonly PreloadLight[];
  /** Images that lights are drawn from instead of a baked mask. */
  readonly textures: readonly string[];
  /** Models the effects place in the world. */
  readonly models: readonly string[];
};

const patterns: ReadonlySet<string> = new Set(lightPatterns);
const images = /\.(png|webp|jpe?g|svg)$/i;

/**
 * Every light style and sprite image in a piece of effect settings, wherever it is declared: a
 * light is any entry with a colour and a light pattern; an image is any `texture` path.
 */
function collect(
  value: unknown,
  lights: Map<string, PreloadLight>,
  textures: Set<string>,
  seen: Set<object>,
) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) collect(item, lights, textures, seen);
    return;
  }
  const entry = value as Record<string, unknown>;
  const { color, pattern, roughness, texture } = entry;
  if (typeof color === 'string' && typeof pattern === 'string' && patterns.has(pattern)) {
    const light: PreloadLight = {
      color,
      pattern: pattern as LightPattern,
      roughness: typeof roughness === 'number' ? roughness : 0,
    };
    lights.set(light.color + '/' + light.pattern + '/' + light.roughness, light);
  }
  if (typeof texture === 'string' && images.test(texture)) textures.add(texture);
  for (const item of Object.values(entry)) collect(item, lights, textures, seen);
}

const skillSlots = ['basic', 0, 1, 2, 3] as const;

/**
 * What the effects of these players load and bake. Each hero's own effect settings declare it;
 * nothing here knows a hero by name. Element looks are included because an infusion can lay one
 * over any hero's attack.
 */
export function combatFxPreload(seats: readonly CombatFxSeat[]): CombatFxPreload {
  const lights = new Map<string, PreloadLight>();
  const textures = new Set<string>();
  const models = new Set<string>();
  const kits = new Map<HeroKit, Set<CombatAttackVisual>>();
  const seen = new Set<object>();
  collect(elementLooks, lights, textures, seen);
  for (const { hero, outfit } of seats) {
    const kit = heroKit(hero);
    // A hero's particle sheet (`sprite`) loads with the kit's attack looks, from `kits`.
    for (const profile of [heroFx(kit), heroFx(hero)]) collect(profile, lights, textures, seen);
    for (const model of heroEffectModels(hero, outfit)) models.add(model);
    let visuals = kits.get(kit);
    if (!visuals) kits.set(kit, (visuals = new Set()));
    for (const skill of skillSlots)
      for (const stage of ['hit', 'cast', 'periodic'] as const)
        for (const allied of [false, true])
          for (const shieldMode of [false, true])
            visuals.add(combatAttackEffect(kit, skill, { stage, allied, shieldMode }).visual);
  }
  const byKey = <T>(entries: Iterable<[string, T]>) =>
    [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, item]) => item);
  return {
    heroes: [...new Set(seats.map(({ hero }) => hero))].sort(),
    kits: byKey([...kits].map(([hero, visuals]) => [hero, { hero, visuals: [...visuals].sort() }])),
    lights: byKey(lights),
    textures: [...textures].sort(),
    models: [...models].sort(),
  };
}

/**
 * The image at `url` as an ink names it: by its path. A painted particle keeps its light in its
 * brightness; a picture with transparency, such as an icon, in its alpha.
 */
export function effectTexture(url: string): TextureSpec {
  const name = url.slice(url.lastIndexOf('/') + 1);
  return {
    id: url,
    url,
    asset: name.slice(0, name.lastIndexOf('.')) || name,
    mask: url.endsWith('.png') ? 'luminance' : 'alpha',
  };
}

/**
 * The images the effects of a preload draw: their lights' images, the kits' particle sheets, the
 * spark every heal shows, the icon of silence and the bursts of magic and lightning hits.
 */
export function preloadTextures(preload: Pick<CombatFxPreload, 'kits' | 'textures'>) {
  const urls = new Set([...preload.textures, healingSpark, silenceIcon, ...hitTextures]);
  for (const { hero } of preload.kits) {
    const sheet = heroFx(hero).sprite;
    if (sheet) urls.add(combatParticle(sheet));
  }
  return [...urls].sort().map(effectTexture);
}

/** The masks the lights of a preload bake: one for each pattern and roughness. */
export function preloadMasks(preload: Pick<CombatFxPreload, 'lights'>) {
  const masks = new Map<string, { pattern: LightPattern; roughness: number }>();
  for (const { pattern, roughness } of preload.lights)
    masks.set(pattern + '/' + roughness, { pattern, roughness });
  return [...masks.values()];
}

/**
 * What a stage makes ready before a match of these players: the masks of their lights and the
 * images their inks name for any driver, and the whole preload for the custom draw that draws
 * their effects, if it has one.
 */
export function combatWarmSpec(seats: readonly CombatFxSeat[], customKey?: string): WarmSpec {
  const preload = combatFxPreload(seats);
  return {
    ...(customKey && { customs: { [customKey]: preload } }),
    lights: preloadMasks(preload),
    textures: preloadTextures(preload),
  };
}
