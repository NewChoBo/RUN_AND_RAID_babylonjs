import { combatSoundDirectory, combatSoundIds } from '#content/combat/sound-assets.ts';
import { combatSoundRecordings } from '#content/combat/sound-recordings.ts';
import { createCombatAudio } from './combat-audio.ts';
import { createEffectPlayer } from './effect-player.ts';

/**
 * The sounds of the survival field, until `signal` aborts. Browsers allow audio only after a
 * press, so the player is unlocked by the presses made while a session runs.
 */
export function createSurvivalAudio(signal: AbortSignal) {
  const effects = createEffectPlayer(combatSoundIds, combatSoundDirectory, combatSoundRecordings);
  let session: AbortSignal | undefined;
  function unlock() {
    if (session && !session.aborted && !document.hidden) effects.unlock();
  }
  document.addEventListener('pointerup', unlock, { signal, capture: true });
  document.addEventListener('keydown', unlock, { signal, capture: true });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) effects.suspend();
      else unlock();
    },
    { signal },
  );
  signal.addEventListener('abort', effects.dispose, { once: true });

  return {
    /** A session begins with the press being handled now. Its sounds stop when `ended` aborts. */
    begin(ended: AbortSignal) {
      session = ended;
      ended.addEventListener('abort', effects.stop, { once: true });
      unlock();
    },
    /** The combat sounds of a session that steps `tickRate` times a second. */
    combat: (tickRate: number) => createCombatAudio(effects.play, tickRate),
  };
}

export type SurvivalCombatAudio = ReturnType<ReturnType<typeof createSurvivalAudio>['combat']>;
