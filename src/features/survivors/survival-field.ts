import { t } from '#content/locales/locale.ts';
import type { FieldMapSource } from '#content/terrain/field-maps.ts';
import { createHeroPractice } from '#game/session/hero-practice.ts';
import { createSurvivalRunField } from '#game/survivors/survival-practice.ts';
import {
  fieldSkills,
  type FieldAttackControl,
  type FieldSkill,
} from '#game/session/field-session.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { quarterDirection } from '#presentation/terrain/quarter-view.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { fieldMapChoice, openFieldPicker, type FieldEntry } from '../combat/field-picker.ts';
import { mountCombatField } from '../combat/field-screen.ts';
import type { FieldEncounter, FieldScenario } from '../combat/field-combat-mode.ts';
import type { PracticeFields } from '../combat/practice-fields.ts';
import { createSurvivalRunHud } from './survival-run-hud.ts';

/** The survivors run on the shared practice field, and the screen that opens it. */
export function createSurvivalField(
  fields: PracticeFields,
  signal: AbortSignal,
  exit: () => void,
  setRunMusic: (running: boolean) => void,
) {
  const openRun = (
    entry: FieldEntry,
    map: FieldMapSource | undefined,
    attacks: FieldAttackControl,
  ) =>
    fields.open(
      entry,
      (seed) => createSurvivalRunField(entry.hero, seed, map, attacks),
      (practice) => {
        const run = practice.run!;
        let runHud: ReturnType<typeof createSurvivalRunHud> | undefined;
        let repaint: (() => void) | undefined;
        const upgrade = (skill: FieldSkill) => {
          if (run.upgrade(fieldSkills.indexOf(skill) as Skill)) repaint?.();
        };
        const progress: FieldEncounter['progress'] = {
          finalDeath: true,
          get blocked() {
            return !!(run.choices || run.outcome);
          },
          get kills() {
            return run.kills;
          },
          mount(parent, changed) {
            repaint = changed;
            runHud = createSurvivalRunHud(parent, practice.hero, run, practice.tickRate, {
              upgrade,
              choose(index) {
                run.choose(index);
                changed();
              },
              retry: entry.restart,
              changeHero: entry.changeHero,
              exit,
            });
          },
          upgrade,
          paint() {
            runHud?.paint(practice.combatView);
          },
        };
        return {
          progress,
          start() {
            setRunMusic(true);
            entry.signal.addEventListener(
              'abort',
              () => {
                if (!signal.aborted) setRunMusic(false);
              },
              { once: true },
            );
          },
        };
      },
    );
  const modeNames = {
    run: 'modeRun',
    slime: 'modePractice',
    terrain: 'modeTerrain',
  } as const;
  const modeInfos = {
    run: 'modeRunInfo',
    slime: 'modePracticeInfo',
    terrain: 'modeTerrainInfo',
  } as const;
  type Mode = keyof typeof modeNames;
  return {
    survival: {
      title: () => t('survivors', 'modeRun'),
      open: openRun,
    } satisfies FieldScenario,
    openSurvival() {
      openFieldPicker(signal, exit, t('survivors', 'selectHero'), (menu) => {
        // The run is the mode; the practice field with one slime stays for trying skills.
        let encounter: Mode = 'run';
        const modes = element('div', menu);
        modes.className = 'survival-mode-choice';
        modes.setAttribute('role', 'group');
        modes.setAttribute('aria-label', t('survivors', 'mode'));
        const modeInfo = element('p', menu);
        modeInfo.className = 'survival-mode-info';
        const modeButtons = (['run', 'slime', 'terrain'] as const).map((mode) => {
          const control = uiButton(t('survivors', modeNames[mode]), {
            action: () => choose(mode),
            variant: 'compact',
          });
          modes.append(control);
          return { mode, control };
        });
        function choose(mode: Mode) {
          encounter = mode;
          for (const { mode: own, control } of modeButtons)
            control.setAttribute('aria-pressed', String(own === mode));
          modeInfo.textContent = t('survivors', modeInfos[mode]);
          map.group.hidden = mode === 'terrain';
        }
        const map = fieldMapChoice(menu);
        choose('run');
        return async (entry) => {
          const chosen = encounter;
          const field =
            chosen === 'run'
              ? await openRun(entry, map.selected(), 'assisted')
              : await fields.open(entry, (seed) =>
                  createHeroPractice(
                    entry.hero,
                    chosen,
                    seed,
                    chosen === 'terrain' ? undefined : map.selected(),
                    'assisted',
                  ),
                );
          return mountCombatField(entry, exit, field, {
            attacks: 'assisted',
            direction: quarterDirection,
          });
        };
      });
    },
  };
}
