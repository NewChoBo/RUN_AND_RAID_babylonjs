import './third-person.css';
import { crosshairSkillOrder } from '#presentation/third-person/quick-cast.ts';
import { t } from '#content/locales/locale.ts';
import type { FieldCombatMode, FieldScenario } from '../combat/field-combat-mode.ts';
import type { DeathmatchView } from '../combat/team-deathmatch.ts';
import { createThirdPersonCamera } from '#presentation/third-person/camera.ts';
import { mountCombatField } from '../combat/field-screen.ts';
import { createThirdPersonControls } from './third-person-controls.ts';
import { openFieldPicker, fieldMapChoice } from '../combat/field-picker.ts';
import { element, uiButton } from '../../ui/elements.ts';

export function openThirdPersonCombat(
  signal: AbortSignal,
  exit: () => void,
  scenarios: readonly [FieldScenario, ...FieldScenario[]],
) {
  openFieldPicker(signal, exit, t('ui', 'thirdPersonCombat'), (menu) => {
    let selected = scenarios[0];
    const group = element('div', menu);
    group.className = 'field-mode-choice';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t('field', 'mode'));
    const rooms = scenarios;
    const settings = new Map<FieldScenario, HTMLElement>();
    for (const scenario of rooms) {
      const button = uiButton(scenario.title(), {
        variant: 'compact',
        action() {
          selected = scenario;
          map.group.hidden = !!scenario.configure;
          help.textContent = instructions(!!scenario.configure);
          for (const [choice, panel] of settings) panel.hidden = choice !== selected;
          for (const peer of group.children)
            peer.setAttribute('aria-pressed', String(peer === button));
        },
      });
      button.setAttribute('aria-pressed', String(scenario === selected));
      group.append(button);
    }
    const help = element('p', menu, instructions(!!selected.configure));
    help.className = 'field-mode-info';
    const map = fieldMapChoice(menu);
    for (const scenario of rooms) {
      if (!scenario.configure) continue;
      const panel = element('section', menu);
      panel.hidden = scenario !== selected;
      scenario.configure(panel);
      settings.set(scenario, panel);
    }
    return async (entry) => {
      const encounter = await selected.open(entry, map.selected(), thirdPersonCombat.attacks);
      entry.signal.throwIfAborted();
      return mountCombatField(entry, exit, encounter, thirdPersonCombat);
    };
  });
}

function instructions(online: boolean) {
  const controls = t('thirdPerson', 'instructions');
  return online ? controls + ' ' + t('teamArena', 'localEsc') : controls;
}

export const thirdPersonCombat: FieldCombatMode = {
  attacks: 'direct',
  quickCast: crosshairSkillOrder,
  title: () => t('ui', 'thirdPersonCombat'),
  keyboardHint: () => t('thirdPerson', 'keyboard'),
  controls: createThirdPersonControls,
};

/** The deathmatch seen from behind the hero. */
export const thirdPersonDeathmatch: DeathmatchView = {
  label: () => t('teamArena', 'viewThird'),
  instructions: () => t('thirdPerson', 'instructions'),
  combat: thirdPersonCombat,
  look: () => {
    const camera = createThirdPersonCamera();
    return (yaw) => camera({ yaw });
  },
};
