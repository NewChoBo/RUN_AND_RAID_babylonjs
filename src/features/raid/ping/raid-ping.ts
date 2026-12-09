import { setButtonIcon } from '../../../ui/icons.ts';
import { RAID_SHORTCUTS } from '#content/raid/battle/controls.ts';
import { enemySlots } from '#content/raid/session/match-format.ts';
import { keyLabel } from '../../../platform/browser/device/preferences.ts';
import { addPickFace } from '../characters/presentation/raid-pick-face.ts';
import { createPingSwipe } from './raid-ping-swipe.ts';
import { t } from '#content/locales/locale.ts';
import type { Team } from '#game/combat/combat-state.ts';
import type { RaidPing, RaidView } from '#game/raid/raid-view.ts';

const directions = ['advance', 'retreat', 'enemy1', 'enemy2'] as const;
const arrows: Record<string, RaidPing> = {
  ArrowUp: 'advance',
  ArrowDown: 'retreat',
  ArrowLeft: 'enemy1',
  ArrowRight: 'enemy2',
};

export function createRaidPing(parent: HTMLElement, send: (intent: RaidPing) => void) {
  const pad = document.createElement('div');
  pad.className = 'raid-ping';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'raid-ping-trigger';
  trigger.textContent = '!';
  const shortcut = keyLabel(RAID_SHORTCUTS.ping);
  trigger.title = t('raid', 'pingHelp', { key: shortcut });
  trigger.setAttribute('aria-keyshortcuts', shortcut);
  trigger.setAttribute('aria-label', t('raid', 'pingTeam'));
  trigger.setAttribute('aria-description', trigger.title);
  const choices = document.createElement('div');
  choices.className = 'raid-ping-choices';
  choices.id = 'raid-ping-choices';
  choices.hidden = true;
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', t('raid', 'pingTeam'));
  trigger.setAttribute('aria-controls', choices.id);
  trigger.setAttribute('aria-expanded', 'false');
  const entries = directions.map((intent) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.ping = intent;
    button.setAttribute('aria-label', t('raid', intent));
    button.title = t('raid', intent);
    const portrait = document.createElement('span');
    if (intent === 'enemy1' || intent === 'enemy2') {
      portrait.className = 'raid-ping-face';
      portrait.setAttribute('aria-hidden', 'true');
      button.append(portrait);
    } else setButtonIcon(button, intent === 'advance' ? 'up' : 'down', t('raid', intent));
    button.onclick = (e) => {
      if (e.detail !== 0 || pointer || choices.hidden || button.disabled) return;
      send(intent);
      close();
      trigger.focus({ preventScroll: true });
    };
    choices.append(button);
    return { intent, button, portrait };
  });
  pad.append(trigger, choices);
  parent.append(pad);
  let pointer: { id: number; opened: boolean; swipe: ReturnType<typeof createPingSwipe> } | null =
    null;
  function dismissOutside(e: PointerEvent) {
    if (!pointer && !pad.contains(e.target as Node)) close();
  }
  function open() {
    choices.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', dismissOutside, true);
  }
  function releasePointer() {
    const id = pointer?.id;
    pointer = null;
    if (id !== undefined && trigger.hasPointerCapture(id)) trigger.releasePointerCapture(id);
    delete pad.dataset.selected;
  }
  function close() {
    releasePointer();
    choices.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', dismissOutside, true);
  }
  function select(e: PointerEvent) {
    const intent = pointer?.swipe.direction(e);
    const choice = entries.find((entry) => entry.intent === intent && !entry.button.disabled);
    if (choice) pad.dataset.selected = choice.intent;
    else delete pad.dataset.selected;
    return choice;
  }
  pad.onpointerdown = (e) => {
    if (e.button !== 0 || pointer || trigger.disabled) return;
    const button = e.target instanceof Element ? e.target.closest('button') : null;
    if (button?.disabled) return;
    e.preventDefault();
    const rect = trigger.getBoundingClientRect();
    pointer = {
      id: e.pointerId,
      opened: Boolean(choices.hidden),
      swipe: createPingSwipe(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
        e,
        !button || button === trigger,
      ),
    };
    trigger.setPointerCapture(e.pointerId);
    open();
    select(e);
  };
  trigger.onpointermove = (e) => {
    if (pointer?.id === e.pointerId) select(e);
  };
  trigger.onpointerup = (e) => {
    if (pointer?.id !== e.pointerId) return;
    const choice = select(e);
    if (pointer.opened && pointer.swipe.isTap) {
      releasePointer();
      return;
    }
    close();
    if (choice) send(choice.intent);
  };
  trigger.onpointercancel = trigger.onlostpointercapture = (e) => {
    if (pointer?.id === e.pointerId) close();
  };
  function toggleKeyboardMenu() {
    if (trigger.disabled || pointer) return;
    if (!choices.hidden) {
      close();
      trigger.focus({ preventScroll: true });
      return;
    }
    open();
    entries[0]!.button.focus();
  }
  trigger.onclick = (e) => {
    if (e.detail === 0) toggleKeyboardMenu();
  };
  pad.onkeydown = (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.stopPropagation();
      return;
    }
    if (choices.hidden) return;
    const choice = entries.find((entry) => entry.intent === arrows[e.key]);
    if (choice || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (choice) choice.button.focus();
      else {
        close();
        trigger.focus();
      }
    }
  };
  pad.addEventListener('focusout', (e) => {
    if (!pointer && !pad.contains(e.relatedTarget as Node | null)) close();
  });
  return {
    close,
    toggleKeyboardMenu,
    update(view: RaidView, team: Team, disabled: boolean) {
      const rivals = enemySlots[team];
      if (view.training || !rivals) {
        if (!choices.hidden) close();
        trigger.disabled = true;
        return;
      }
      if (disabled && !choices.hidden) close();
      trigger.disabled = disabled;
      for (const { intent, button, portrait } of entries) {
        if (intent !== 'enemy1' && intent !== 'enemy2') continue;
        const enemy = view.combatants[rivals[intent === 'enemy1' ? 0 : 1]]!;
        button.disabled = enemy.respawn > 0;
        if (button.disabled && pad.dataset.selected === intent) delete pad.dataset.selected;
        if (portrait.dataset.hero === enemy.hero) continue;
        portrait.dataset.hero = enemy.hero;
        portrait.replaceChildren();
        addPickFace(portrait, enemy.hero);
        button.title = t('raid', intent) + ' · ' + t('combat', enemy.hero);
        button.setAttribute('aria-label', button.title);
      }
    },
  };
}
