import './third-person.css';
import { crosshairSkillOrder } from '#presentation/third-person/quick-cast.ts';
import { t } from '#content/locales/locale.ts';
import type { FieldCombatMode, FieldScenario } from '../combat/field-combat-mode.ts';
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
    group.className = 'survival-mode-choice';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t('survivors', 'mode'));
    for (const scenario of scenarios) {
      const button = uiButton(scenario.title(), {
        variant: 'compact',
        action() {
          selected = scenario;
          for (const peer of group.children)
            peer.setAttribute('aria-pressed', String(peer === button));
        },
      });
      button.setAttribute('aria-pressed', String(scenario === selected));
      group.append(button);
    }
    element('p', menu, t('thirdPerson', 'instructions')).className = 'survival-mode-info';
    const map = fieldMapChoice(menu);
    return async (entry) => {
      const encounter = await selected.open(entry, map.selected(), thirdPersonCombat.attacks);
      entry.signal.throwIfAborted();
      return mountCombatField(entry, exit, encounter, thirdPersonCombat);
    };
  });
}

const thirdPersonCombat: FieldCombatMode = {
  attacks: 'direct',
  quickCast: crosshairSkillOrder,
  title: () => t('ui', 'thirdPersonCombat'),
  keyboardHint: () => t('thirdPerson', 'keyboard'),
  controls: createThirdPersonControls,
};
