import { setButtonIcon } from './icons.ts';
import { RAID_SHORTCUTS } from '../content/raid/controls.ts';
import { keyLabel } from '../platform/browser/preferences.ts';
import { addPickFace } from './raid-pick-face.ts';
import { raidText as t } from '../content/locales/run-and-raid.ts';
import { enemySlots, type RaidPing, type RaidView, type Team } from '../game/raid/raid-view.ts';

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
  trigger.title = t('pingHelp', { key: shortcut });
  trigger.setAttribute('aria-keyshortcuts', shortcut);
  trigger.setAttribute('aria-label', t('pingTeam'));
  trigger.setAttribute('aria-description', trigger.title);
  const choices = document.createElement('div');
  choices.className = 'raid-ping-choices';
  choices.id = 'raid-ping-choices';
  choices.hidden = true;
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', t('pingTeam'));
  trigger.setAttribute('aria-controls', choices.id);
  trigger.setAttribute('aria-expanded', 'false');
  const entries = directions.map((intent) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.ping = intent;
    button.setAttribute('aria-label', t(intent));
    button.title = t(intent);
    const portrait = document.createElement('span');
    if (intent === 'enemy1' || intent === 'enemy2') {
      portrait.className = 'raid-ping-face';
      portrait.setAttribute('aria-hidden', 'true');
      button.append(portrait);
    } else setButtonIcon(button, intent === 'advance' ? 'up' : 'down', t(intent));
    button.onclick = (e) => {
      if (e.detail !== 0 || pointerId !== null || choices.hidden || button.disabled) return;
      send(intent);
      close();
      trigger.focus({ preventScroll: true });
    };
    choices.append(button);
    return { intent, button, portrait };
  });
  pad.append(trigger, choices);
  parent.append(pad);
  let pointerId: number | null = null;
  let openingTap = false;
  function dismissOutside(e: PointerEvent) {
    if (pointerId === null && !pad.contains(e.target as Node)) close();
  }
  function open() {
    choices.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', dismissOutside, true);
  }
  function releasePointer() {
    const id = pointerId;
    pointerId = null;
    if (id !== null && trigger.hasPointerCapture(id)) trigger.releasePointerCapture(id);
    delete pad.dataset.selected;
  }
  function close() {
    releasePointer();
    choices.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', dismissOutside, true);
  }
  function hitButton(e: PointerEvent) {
    // Pointer capture routes events to the trigger even when a choice is under the finger.
    return document.elementFromPoint(e.clientX, e.clientY)?.closest('button');
  }
  function choiceFor(button: HTMLButtonElement | null | undefined) {
    return entries.find((entry) => entry.button === button && !entry.button.disabled);
  }
  pad.onpointerdown = (e) => {
    if (e.button !== 0 || pointerId !== null || trigger.disabled) return;
    e.preventDefault();
    openingTap = !!choices.hidden;
    pointerId = e.pointerId;
    trigger.setPointerCapture(e.pointerId);
    open();
    const choice = choiceFor(hitButton(e));
    if (choice) pad.dataset.selected = choice.intent;
  };
  trigger.onpointermove = (e) => {
    if (pointerId !== e.pointerId) return;
    const button = hitButton(e);
    if (button !== trigger) openingTap = false;
    const choice = choiceFor(button);
    if (choice) pad.dataset.selected = choice.intent;
    else delete pad.dataset.selected;
  };
  trigger.onpointerup = (e) => {
    if (pointerId !== e.pointerId) return;
    const button = hitButton(e);
    if (openingTap && button === trigger) {
      releasePointer();
      return;
    }
    const choice = choiceFor(button);
    close();
    if (choice) send(choice.intent);
  };
  trigger.onpointercancel = trigger.onlostpointercapture = (e) => {
    if (pointerId === e.pointerId) close();
  };
  function toggleKeyboardMenu() {
    if (trigger.disabled || pointerId !== null) return;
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
    if (pointerId === null && !pad.contains(e.relatedTarget as Node | null)) close();
  });
  return {
    close,
    toggleKeyboardMenu,
    update(view: RaidView, team: Team, disabled: boolean) {
      if (disabled && !choices.hidden) close();
      trigger.disabled = disabled;
      for (const { intent, button, portrait } of entries) {
        if (intent !== 'enemy1' && intent !== 'enemy2') continue;
        const enemy = view.runners[enemySlots[team][intent === 'enemy1' ? 0 : 1]]!;
        button.disabled = enemy.respawn > 0;
        if (button.disabled && pad.dataset.selected === intent) delete pad.dataset.selected;
        if (portrait.dataset.hero === enemy.hero) continue;
        portrait.dataset.hero = enemy.hero;
        portrait.replaceChildren();
        addPickFace(portrait, enemy.hero);
        button.title = t(intent) + ' · ' + t(enemy.hero);
        button.setAttribute('aria-label', button.title);
      }
    },
  };
}
