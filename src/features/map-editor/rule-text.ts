import { t } from '#content/locales/locale.ts';
import type { EditorMap } from '#content/terrain/map-project.ts';
import type { MapEvent } from '#game/session/map-scenario.ts';

export function mapObjectLabel(map: EditorMap, id: string) {
  const i = map.pieces.findIndex((p) => p.id === id);
  const asset = map.pieces[i]?.asset;
  return typeof asset === 'string'
    ? i + 1 + ' · ' + t('editor', asset)
    : t('editor', 'chooseObject');
}
export function eventSentence(e: MapEvent, map: EditorMap) {
  const w = e.when,
    a = e.action;
  const result = t(
    'editor',
    a.kind === 'win'
      ? 'resultWin'
      : a.kind === 'lose'
        ? 'resultLose'
        : a.kind === 'score'
          ? 'resultScore'
          : 'resultMessage',
    { value: a.kind === 'score' ? a.points : a.kind === 'message' ? a.text : '' },
  );
  switch (w.kind) {
    case 'kills':
      return t('editor', 'killsSentence', { count: w.count, result });
    case 'soleSurvivor':
      return t('editor', 'survivorSentence', { result });
    case 'destroyed':
      return t('editor', 'destroyedSentence', { object: mapObjectLabel(map, w.object), result });
    default:
      return t('editor', w.kind) + ' → ' + t('editor', a.kind);
  }
}
