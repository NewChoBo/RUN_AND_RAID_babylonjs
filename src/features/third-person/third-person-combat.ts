import './third-person.css';
import type { FieldMap } from '#content/terrain/field-maps.ts';
import { crosshairSkillOrder } from '#presentation/third-person/quick-cast.ts';
import { t } from '#content/locales/locale.ts';
import type { FieldCombatMode, FieldScenario } from '../combat/field-combat-mode.ts';
import { deathmatchScenario } from '../combat/team-deathmatch.ts';
import { arenaRenderHost } from '../../platform/browser/rendering/arena-renderer.ts';
import { behindHero } from '#presentation/third-person/camera.ts';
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
    const rooms = [
      ...scenarios,
      deathmatchScenario((surface, signal, label, game, slot) =>
        arenaRenderHost(surface, signal, label, game, slot, behindHero),
      ),
    ];
    const settings = new Map<FieldScenario, HTMLElement>();
    for (const scenario of rooms) {
      const button = uiButton(scenario.title(), {
        variant: 'compact',
        action() {
          selected = scenario;
          map.group.hidden = !!scenario.configure;
          help.textContent = scenario.configure
            ? t('teamArena', 'localEsc')
            : t('thirdPerson', 'instructions');
          for (const [choice, panel] of settings) panel.hidden = choice !== selected;
          for (const peer of group.children)
            peer.setAttribute('aria-pressed', String(peer === button));
        },
      });
      button.setAttribute('aria-pressed', String(scenario === selected));
      group.append(button);
    }
    const help = element('p', menu, t('thirdPerson', 'instructions'));
    help.className = 'survival-mode-info';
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

const thirdPersonCombat: FieldCombatMode = {
  attacks: 'direct',
  quickCast: crosshairSkillOrder,
  title: () => t('ui', 'thirdPersonCombat'),
  keyboardHint: () => t('thirdPerson', 'keyboard'),
  controls: createThirdPersonControls,
};

export function testFieldMap(
  signal: AbortSignal,
  exit: () => void,
  training: FieldScenario,
  map: FieldMap,
) {
  openFieldPicker(
    signal,
    exit,
    t('editor', 'test'),
    () => async (entry) => {
      const encounter = await training.open(entry, map, thirdPersonCombat.attacks);
      entry.signal.throwIfAborted();
      return mountCombatField(entry, exit, encounter, thirdPersonCombat);
    },
    t('editor', 'back'),
  );
}
