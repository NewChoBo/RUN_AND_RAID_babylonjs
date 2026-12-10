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
   * allows audio; a take that fails to load is left out.
   */
  prepare(sounds: readonly string[]): Promise<void>;
}

/**
 * The combat sounds of one match: the presentation layer decides what is heard each update, and
 * this plays it, a hero's adopted takes through `takes`, synthesized clips through `play`.
 */
export function createCombatAudio(play: Play, tickRate: number, takes?: TakePlayer) {
  const sounds = createCombatSounds(tickRate, Math.random);
  const prepared = new Set<HeroId>();

  /** Load the takes of these heroes. A match calls it while it loads, before the first cast. */
  async function prepareHeroes(heroes: readonly HeroId[]) {
    if (!takes) return;
    const fresh = heroes.filter((hero) => !prepared.has(hero));
    for (const hero of fresh) prepared.add(hero);
    await Promise.all(fresh.map((hero) => takes.prepare(heroSoundIds(hero))));
  }

  /** A hero that joins without being prepared starts loading when first seen. */
  function prepare(view: CombatSoundView) {
    for (const { hero } of view.combatants) if (!prepared.has(hero)) void prepareHeroes([hero]);
  }

  function perform(request: SoundRequest) {
    if (request.sound !== undefined && takes?.play({ ...request, sound: request.sound })) return;
    if (!request.clip || request.voice || request.delay) return;
    const args: [number, number?, number?] = [request.volume];
    if (request.speed !== undefined) args.push(request.speed);
    if (request.voiceLimit !== undefined) args.push(request.voiceLimit);
    play(request.clip, ...args);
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
