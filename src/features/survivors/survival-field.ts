import { t } from '#content/locales/locale.ts';
import type { FieldMapSource } from '#content/terrain/field-maps.ts';
import { createHeroPractice } from '#game/survivors/hero-practice.ts';
import type { PracticeEncounter } from '#game/survivors/practice-session.ts';
import {
  fieldSkills,
  type FieldAttackControl,
  type FieldSkill,
} from '#game/session/field-session.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { survivalFieldDirection } from '#presentation/survivors/survival-camera.ts';
import { createSurvivalAudio } from '../../platform/browser/audio/survivors/survival-audio.ts';
import { createSurvivalRenderHost } from '../../platform/browser/rendering/survivors/survival-render-host.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { fieldMapChoice, openFieldPicker, type FieldEntry } from '../combat/field-picker.ts';
import { mountCombatField } from '../combat/field-screen.ts';
import type { FieldEncounter, FieldScenario } from '../combat/field-combat-mode.ts';
import { createSurvivalRunHud } from './survival-run-hud.ts';

export function createFieldEncounters(
  signal: AbortSignal,
  exit: () => void,
  setRunMusic: (running: boolean) => void,
) {
  const audio = createSurvivalAudio(signal);
  async function open(
    entry: FieldEntry,
    encounter: PracticeEncounter,
    map: FieldMapSource | undefined,
    attacks: FieldAttackControl,
  ): Promise<FieldEncounter> {
    audio.begin(entry.signal);
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const practice = await createHeroPractice(entry.hero, encounter, seed, map, attacks);
    entry.signal.throwIfAborted();
    const sound = audio.combat(practice.tickRate);
    const run = practice.run;
    let runHud: ReturnType<typeof createSurvivalRunHud> | undefined;
    let repaint: (() => void) | undefined;
    const upgrade = (skill: FieldSkill) => {
      if (run?.upgrade(fieldSkills.indexOf(skill) as Skill)) repaint?.();
    };
    const progress: FieldEncounter['progress'] = run && {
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
      session: practice,
      ...(practice.structures && { readMapBattle: () => practice.mapBattleState }),
      renderer: (surface, label) =>
        createSurvivalRenderHost(surface, entry.signal, practice, label),
      start() {
        if (!run) return;
        setRunMusic(true);
        entry.signal.addEventListener(
          'abort',
          () => {
            if (!signal.aborted) setRunMusic(false);
          },
          { once: true },
        );
      },
      ticked: () => sound.update(practice.combatView, practice.playerSlot),
      progress,
    };
  }
  return {
    survival: {
      title: () => t('survivors', 'modeRun'),
      open: (entry, map, attacks) => open(entry, 'run', map, attacks),
    } satisfies FieldScenario,
    training: {
      title: () => t('ui', 'trainingGround'),
      open: (entry, map, attacks) => open(entry, 'practice', map, attacks),
    } satisfies FieldScenario,
    openSurvival() {
      openFieldPicker(signal, exit, t('survivors', 'selectHero'), (menu) => {
        // The run is the mode; the practice field with one slime stays for trying skills.
        let encounter: PracticeEncounter = 'run';
        const modes = element('div', menu);
        modes.className = 'survival-mode-choice';
        modes.setAttribute('role', 'group');
        modes.setAttribute('aria-label', t('survivors', 'mode'));
        const modeInfo = element('p', menu);
        modeInfo.className = 'survival-mode-info';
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
        const modeButtons = (['run', 'slime', 'terrain'] as const).map((mode) => {
          const control = uiButton(t('survivors', modeNames[mode]), {
            action: () => choose(mode),
            variant: 'compact',
          });
          modes.append(control);
          return { mode, control };
        });
        function choose(mode: keyof typeof modeNames) {
          encounter = mode;
          for (const { mode: own, control } of modeButtons)
            control.setAttribute('aria-pressed', String(own === mode));
          modeInfo.textContent = t('survivors', modeInfos[mode]);
          map.group.hidden = mode === 'terrain';
        }
        const map = fieldMapChoice(menu);
        choose('run');
        return async (entry) => {
          const field = await open(
            entry,
            encounter,
            encounter === 'terrain' ? undefined : map.selected(),
            'assisted',
          );
          return mountCombatField(entry, exit, field, {
            attacks: 'assisted',
            direction: survivalFieldDirection,
          });
        };
      });
    },
  };
}
