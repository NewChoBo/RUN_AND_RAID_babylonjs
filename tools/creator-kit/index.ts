import { readLibrary } from '#content/terrain/map-project.ts';
import type { MapScriptEvent } from '#game/session/map-scenario.ts';
import { openMapEditor } from '../../src/features/map-editor/map-editor.ts';
import { testEditorMap } from '../../src/features/map-editor/map-playtest.ts';
import { createFieldEncounters } from '../../src/features/survivors/survival-field.ts';
import { thirdPersonCombat } from '../../src/features/third-person/third-person-combat.ts';
import { installSettings } from '../../src/features/settings/settings.ts';

export type { MapScriptEvent } from '#game/session/map-scenario.ts';

export interface EditorProject {
  /** JSON text of the editor v2 library. Used on first open. */
  readonly library: string;
  readonly storageKey: string;
  /** Authored rules run first. Script events are evaluated in array order on each playtest. */
  readonly events?: (map: { id: string; name: string }) => readonly MapScriptEvent[];
  readonly onExit: () => void;
}

/** Open the gate starter's editor and local playtest. Abort the signal to release both. */
export function openEditor(project: EditorProject, signal: AbortSignal): void {
  signal.throwIfAborted();
  const initial = readLibrary(project.library);
  if (!initial || !project.storageKey.trim())
    throw new Error('Expected a v2 map library and a storage key.');
  installSettings(() => true, signal);
  const encounters = createFieldEncounters(signal, project.onExit, () => {});
  openMapEditor(
    signal,
    project.onExit,
    (map, lifetime, back) => {
      testEditorMap(lifetime, back, encounters.training, map, thirdPersonCombat, {
        heroes: ['longshot'],
        events: project.events,
      });
    },
    { initial, storageKey: project.storageKey },
  );
}
