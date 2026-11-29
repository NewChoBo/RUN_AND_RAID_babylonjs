import { raidText as t } from '../../../content/locales/run-and-raid.ts';
import { uiText as ui } from '../../../content/locales/ui.ts';
import { RAID_CONTROL_RANGES } from '../../../content/raid/battle/controls.ts';
import type { RaidHudSettings } from '../../../platform/browser/device/preferences.ts';
import { button, element } from '../../../ui/elements.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import { createBattleSettings } from '../../settings/battle-settings.ts';
import { openSettings } from '../../settings/settings.ts';
import './raid-menu.css';

interface MenuActions {
  closeSettings(): void;
  toggleMatchPause(): void;
  leave(): void;
  setHudPreference(key: keyof RaidHudSettings, value: number): void;
}

export function createRaidMenu(root: HTMLElement, actions: MenuActions, saved: RaidHudSettings) {
  const panel = element('dialog', document.body);
  panel.id = 'raid-match-settings';
  panel.className = 'raid-panel';
  panel.hidden = true;
  panel.dataset.screen = 'settings';
  panel.setAttribute('aria-labelledby', 'raid-menu-title');
  const header = element('header', panel);
  const title = element('h2', header, ui('settings'));
  title.id = 'raid-menu-title';
  let moreSettings: HTMLDialogElement | undefined;
  const settings = button(header, '', () => {
    moreSettings = openSettings();
    moreSettings.addEventListener(
      'close',
      () => {
        moreSettings = undefined;
        options.refresh();
      },
      { once: true },
    );
  });
  setButtonIcon(settings, 'more', ui('moreSettings'));
  settings.setAttribute('aria-haspopup', 'dialog');
  settings.setAttribute('aria-controls', 'game-settings');
  const close = button(header, '', actions.closeSettings);
  close.dataset.resumeRaid = '';
  const body = element('div', panel);
  body.className = 'ui-dialog-body raid-menu-body';
  const reason = element('p', body);
  reason.className = 'raid-menu-reason';
  const matchPause = button(body, t('pauseCustomMatch'), actions.toggleMatchPause);
  matchPause.className = 'raid-match-pause-toggle';
  matchPause.hidden = true;
  let paused = false;
  const card = element('div', body);
  const options = createBattleSettings(card, 'match');
  function addHudSlider(
    key: keyof RaidHudSettings,
    label: string,
    format: (value: number) => string,
    apply?: (value: number) => void,
  ) {
    const limits = RAID_CONTROL_RANGES[key];
    const row = element('label', card);
    row.className = 'raid-hud-range';
    element('span', row, label);
    const slider = element('input', row);
    slider.type = 'range';
    slider.min = String(limits.min);
    slider.max = String(limits.max);
    slider.step = String(limits.step);
    slider.value = String(saved[key]);
    const readout = element('span', row);
    readout.setAttribute('aria-hidden', 'true');
    const paint = () => {
      const value = slider.valueAsNumber;
      readout.textContent = format(value);
      slider.setAttribute('aria-valuetext', readout.textContent);
      apply?.(value);
    };
    paint();
    slider.oninput = paint;
    slider.onchange = () => actions.setHudPreference(key, slider.valueAsNumber);
    return row;
  }
  addHudSlider(
    'raidSkillSize',
    t('skillSize'),
    (value) => value + '%',
    (percent) => {
      root.style.setProperty('--skill-scale', String(percent / 100));
      root.classList.toggle('large-skills', percent > 100);
    },
  ).classList.add('raid-skill-size');
  addHudSlider(
    'raidHudPadding',
    t('hudPadding'),
    (value) => value + 'px',
    (pixels) => {
      root.style.setProperty('--hud-padding', pixels + 'px');
    },
  );
  addHudSlider('sensitivity', t('aimSensitivity'), (value) => Math.round(value * 100) + '%');

  const footer = element('footer', panel);
  const surrender = button(footer, ui('surrender'));
  surrender.className = 'raid-surrender';
  surrender.disabled = true;
  element('small', surrender, ui('notImplemented'));
  button(footer, ui('leaveMatch'), actions.leave).className = 'raid-leave';
  panel.oncancel = (e) => {
    e.preventDefault();
    actions.closeSettings();
  };
  panel.addEventListener('keydown', (e) => e.stopPropagation());
  function hide() {
    moreSettings?.close();
    if (panel.open) panel.close();
    panel.hidden = true;
  }
  function show(online: boolean) {
    panel.hidden = false;
    setButtonIcon(close, 'close', online ? ui('close') : t('resume'));
    reason.textContent = t(paused ? 'customMatchPaused' : 'onlineMenu');
    reason.hidden = !online;
    options.refresh();
    if (!panel.open) panel.showModal();
    close.focus({ preventScroll: true });
  }
  function setMatchPause(active: boolean, canPause: boolean) {
    paused = active;
    matchPause.hidden = !canPause;
    matchPause.textContent = t(active ? 'resumeCustomMatch' : 'pauseCustomMatch');
    reason.textContent = t(active ? 'customMatchPaused' : 'onlineMenu');
  }
  return { show, hide, isOpen: () => panel.open, setMatchPause };
}
