import { t } from '#content/locales/locale.ts';
import { createHeroPractice, type HeroPractice } from '#game/session/hero-practice.ts';
import type { FieldRun } from '#game/session/field-run.ts';
import { createFieldAudio } from '../../platform/browser/audio/field-audio.ts';
import { createPracticeRenderHost } from '../../platform/browser/rendering/practice-render-host.ts';
import type { FieldEncounter, FieldScenario } from './field-combat-mode.ts';
import type { FieldEntry } from './field-picker.ts';

/** What a mode adds to a practice field it opens: its own HUD and what starts with the fight. */
export interface PracticeFieldExtras {
  readonly progress?: FieldEncounter['progress'];
  start?(): void;
}

/**
 * Practice fields as field encounters, until `signal` aborts: the session, its renderer and its
 * sounds. A mode opens its own session on one with `open`; the training ground needs none.
 */
export function createPracticeFields(signal: AbortSignal) {
  const audio = createFieldAudio(signal);
  /** `create` builds the session from a fresh seed. `extras` reads the session once it is built. */
  async function open<Run extends FieldRun>(
    entry: FieldEntry,
    create: (seed: number) => Promise<HeroPractice<Run>>,
    extras?: (practice: HeroPractice<Run>) => PracticeFieldExtras,
  ): Promise<FieldEncounter> {
    audio.begin(entry.signal);
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const practice = await create(seed);
    entry.signal.throwIfAborted();
    const sound = audio.combat(practice.tickRate);
    // The field's sounds load with it, not on the first cast.
    await sound.prepareHeroes(practice.combatView.combatants.map(({ hero }) => hero));
    entry.signal.throwIfAborted();
    const { progress, start } = extras?.(practice) ?? {};
    return {
      session: practice,
      ...(practice.structures && { readMapBattle: () => practice.mapBattleState }),
      renderer: (surface, label) =>
        createPracticeRenderHost(surface, entry.signal, practice, label),
      start: () => start?.(),
      ticked: () => sound.update(practice.combatView, practice.playerSlot),
      progress,
    };
  }
  return {
    open,
    /** Training dummies on the open field or on a map, and a map's own battle. */
    training: {
      title: () => t('ui', 'trainingGround'),
      open: (entry, map, attacks) =>
        open(entry, (seed) => createHeroPractice(entry.hero, 'practice', seed, map, attacks)),
    } satisfies FieldScenario,
  };
}

export type PracticeFields = ReturnType<typeof createPracticeFields>;
