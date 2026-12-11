import { heroSoundIds } from '#content/combat/hero-sounds/catalog.ts';
import type { CombatSoundId } from '#content/combat/sound-assets.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import {
  createCombatSounds,
  type CombatSoundView,
  type SoundRequest,
} from '#presentation/combat/audio/combat-sounds.ts';

type Play = (clip: CombatSoundId, volume: number, speed?: number, voiceLimit?: number) => void;

/** Plays adopted takes of generated sounds; false when the sound is not loaded. */
export interface TakePlayer {
  play(request: SoundRequest & { readonly sound: string }): boolean;
  /**
   * Load these sounds' takes. Resolves once they are fetched, and decoded if the browser already
   * allows audio; a take that fails to load is left out. Resolves to whether every file arrived.
   */
  prepare(sounds: readonly string[]): Promise<boolean>;
}

/**
 * The combat sounds of one match: the presentation layer decides what is heard each update, and
 * this plays it, a hero's adopted takes through `takes`, synthesized clips through `play`.
 */
export function createCombatAudio(play: Play, tickRate: number, takes?: TakePlayer) {
  const sounds = createCombatSounds(tickRate, Math.random);
  /**
   * Each hero's loading, shared by everyone who asks for it, so a second caller waits for the
   * same takes rather than resolving before they have loaded. A load that failed or left a take
   * out is forgotten, to be asked for again; the match does not wait for it.
   */
  const loading = new Map<HeroId, Promise<void>>();

  function prepareHero(player: TakePlayer, hero: HeroId) {
    let load = loading.get(hero);
    if (!load) {
      load = player.prepare(heroSoundIds(hero)).then(
        (complete) => {
          if (!complete) loading.delete(hero);
        },
        (error: unknown) => {
          loading.delete(hero);
          throw error;
        },
      );
      loading.set(hero, load);
    }
    return load;
  }

  /**
   * Load the takes of these heroes. A match calls it while it loads, before the first cast; it
   * resolves once every one of them has loaded, whoever started the loading.
   */
  async function prepareHeroes(heroes: readonly HeroId[]) {
    if (!takes) return;
    await Promise.all(heroes.map((hero) => prepareHero(takes, hero)));
  }

  /** A hero that joins without being prepared starts loading when first seen. */
  function prepare(view: CombatSoundView) {
    if (!takes) return;
    for (const { hero } of view.combatants)
      if (!loading.has(hero)) void prepareHero(takes, hero).catch(() => undefined);
  }

  function perform(request: SoundRequest) {
    if (request.sound !== undefined && takes?.play({ ...request, sound: request.sound })) return;
    if (!request.clip || request.voice || request.delay) return;
    // Each argument keeps its place: a request may set a voice limit without a speed.
    play(request.clip, request.volume, request.speed, request.voiceLimit);
  }

  return {
    prepareHeroes,
    reset: sounds.reset,
    skipPast(view: CombatSoundView) {
      prepare(view);
      sounds.skipPast(view);
    },
    update(view: CombatSoundView, slot: number) {
      prepare(view);
      for (const request of sounds.update(view, slot)) perform(request);
    },
  };
}
