import { createCombatAudio } from '../combat-audio.ts';
import { bindAudioUnlock, createCombatEffectPlayer } from '../effect-player.ts';

/**
 * The sounds of the survival field, until `signal` aborts. Browsers allow audio only after a
 * press, so the player is unlocked by the presses made while a session runs.
 */
export function createSurvivalAudio(signal: AbortSignal) {
  const effects = createCombatEffectPlayer();
  let session: AbortSignal | undefined;
  function unlock() {
    if (session && !session.aborted && !document.hidden) effects.unlock();
  }
  bindAudioUnlock(unlock, signal);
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
    combat: (tickRate: number) => createCombatAudio(effects.play, tickRate, effects.takes),
  };
}

export type SurvivalCombatAudio = ReturnType<ReturnType<typeof createSurvivalAudio>['combat']>;
