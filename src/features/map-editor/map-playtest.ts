import { t } from '#content/locales/locale.ts';
import { draftFieldMap } from '#content/terrain/map-draft.ts';
import { type EditorMap } from '#content/terrain/map-project.ts';
import { MapScenarioRun } from '#game/session/map-scenario.ts';
import { quarterDirection } from '#presentation/terrain/quarter-view.ts';
import { element, uiButton } from '../../ui/elements.ts';
import type { FieldCombatMode, FieldScenario } from '../combat/field-combat-mode.ts';
import { openFieldPicker } from '../combat/field-picker.ts';
import { mountCombatField } from '../combat/field-screen.ts';
import { mapObjectLabel } from './rule-text.ts';

export function testEditorMap(
  signal: AbortSignal,
  exit: () => void,
  training: FieldScenario,
  map: EditorMap,
  tps: FieldCombatMode,
) {
  const mode =
    map.view === 'third' ? tps : { attacks: 'assisted' as const, direction: quarterDirection };
  openFieldPicker(
    signal,
    exit,
    map.name,
    () => async (entry) => {
      const field = await training.open(
        entry,
        draftFieldMap(map.pieces, map.scenario),
        mode.attacks,
      );
      entry.signal.throwIfAborted();
      const { session } = field;
      const run = new MapScenarioRun(map.scenario, session.tickRate);
      const killGoals = map.scenario.events
        .flatMap(({ when }) => (when.kind === 'kills' ? [when.count] : []))
        .sort((a, b) => a - b);
      const elimination = map.scenario.events.some(({ when }) => when.kind === 'soleSurvivor');
      let battle = field.readMapBattle?.();
      run.step(session.tick, session.position, battle);
      const advance = () => {
        battle = field.readMapBattle?.();
        run.step(session.tick, session.position, battle);
      };
      let status: HTMLElement;
      let output: HTMLElement;
      let retry: HTMLButtonElement;
      return mountCombatField(
        entry,
        exit,
        {
          ...field,
          afterStep: advance,
          progress: {
            get blocked() {
              return !!run.outcome;
            },
            mount(parent) {
              status = element('aside', parent);
              status.className = 'map-trial-status ui-surface';
              output = element('output', status);
              retry = uiButton(t('editor', 'retry'), { variant: 'compact', action: entry.restart });
              status.append(retry);
            },
            paint() {
              const kills = battle?.kills ?? 0;
              const goal =
                killGoals.find((n) => kills < n || (run.outcome && kills === n)) ??
                killGoals.at(-1);
              const parts = [
                run.outcome && t('editor', run.outcome),
                run.message,
                ...(battle
                  ? [
                      goal && t('editor', 'killHud', { value: kills, target: goal }),
                      elimination &&
                        t('editor', 'aliveHud', {
                          value: battle.alive,
                          total: battle.participants,
                        }),
                      ...(battle.objects?.map(
                        (o) => mapObjectLabel(map, o.id) + ' ' + o.hp + '/' + o.maxHp,
                      ) ?? []),
                    ]
                  : []),
                run.score || map.scenario.target
                  ? t('editor', 'scoreHud', {
                      value: map.scenario.target
                        ? run.score + ' / ' + map.scenario.target
                        : run.score,
                    })
                  : '',
                map.scenario.limit ? t('editor', 'timeHud', { value: run.remaining }) : '',
              ].filter(Boolean);
              const text = parts.join(' · ');
              if (text !== output.textContent) output.textContent = text;
              status.hidden = !text;
              retry.hidden = !run.outcome;
            },
          },
        },
        mode,
      );
    },
    t('editor', 'back'),
  );
}
