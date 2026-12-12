import { createPracticeFields } from '../features/combat/practice-fields.ts';
import { openTeamDeathmatch } from '../features/combat/team-deathmatch.ts';
import { openMapEditor } from '../features/map-editor/map-editor.ts';
import { testEditorMap } from '../features/map-editor/map-playtest.ts';
import { modes } from './modes.ts';

export type FieldScreen = 'survival' | 'third-person' | 'deathmatch' | 'map-editor';

/**
 * Open a screen played on the practice fields. The routes load this module when one is first
 * opened: the fields, their maps and their modes are not part of the lobby's download.
 */
export async function openFieldScreen(
  screen: FieldScreen,
  signal: AbortSignal,
  exit: () => void,
  playMusic: (running: boolean) => void,
) {
  const [createSurvivalField, thirdPerson] = await Promise.all([
    modes.survivors.load(),
    modes.thirdPerson.load(),
  ]);
  if (signal.aborted) return;
  const fields = createPracticeFields(signal);
  const survivors = createSurvivalField(fields, signal, exit, playMusic);
  if (screen === 'map-editor')
    openMapEditor(signal, exit, (map, lifetime, back) =>
      testEditorMap(lifetime, back, fields.training, map, thirdPerson.combat),
    );
  else if (screen === 'deathmatch') openTeamDeathmatch(signal, exit, [thirdPerson.deathmatch]);
  else if (screen === 'third-person')
    thirdPerson.open(signal, exit, [survivors.survival, fields.training]);
  else survivors.openSurvival();
}
