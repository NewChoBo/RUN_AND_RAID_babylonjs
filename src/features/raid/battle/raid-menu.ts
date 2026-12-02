import { translate } from '#content/locales/locale.ts';
import { button, element } from '../../../ui/elements.ts';
import { setButtonIcon } from '../../../ui/icons.ts';
import { createBattleSettings } from '../../settings/battle-settings.ts';
import { openSettings } from '../../settings/settings.ts';
import './raid-menu.css';

interface MenuActions {
  closeSettings(): void;
  toggleMatchPause(): void;
  leave(): void;
}

export function createRaidMenu(root: HTMLElement, actions: MenuActions) {
  const panel = element('dialog', document.body);
  panel.id = 'raid-match-settings';
  panel.className = 'raid-panel';
  panel.hidden = true;
  panel.dataset.screen = 'settings';
  panel.setAttribute('aria-labelledby', 'raid-menu-title');
  const header = element('header', panel);
  const title = element('h2', header, translate('ui', 'settings'));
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
  setButtonIcon(settings, 'more', translate('ui', 'moreSettings'));
  settings.setAttribute('aria-haspopup', 'dialog');
  settings.setAttribute('aria-controls', 'game-settings');
  const close = button(header, '', actions.closeSettings);
  close.dataset.resumeRaid = '';
  const body = element('div', panel);
  body.className = 'ui-dialog-body raid-menu-body';
  const reason = element('p', body);
  reason.className = 'raid-menu-reason';
  const matchPause = button(body, translate('raid', 'pauseCustomMatch'), actions.toggleMatchPause);
  matchPause.className = 'raid-match-pause-toggle';
  matchPause.hidden = true;
  let paused = false;
  const options = createBattleSettings(body, 'match', (key, value) => {
    if (key === 'raidSkillSize') {
      root.style.setProperty('--skill-scale', String(value / 100));
      root.classList.toggle('large-skills', value > 100);
    } else if (key === 'raidHudPadding') {
      root.style.setProperty('--hud-padding', value + 'px');
    }
  });

  const footer = element('footer', panel);
  const surrender = button(footer, translate('ui', 'surrender'));
  surrender.className = 'raid-surrender';
  surrender.disabled = true;
  element('small', surrender, translate('ui', 'notImplemented'));
  button(footer, translate('ui', 'leaveMatch'), actions.leave).className = 'raid-leave';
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
    setButtonIcon(close, 'close', online ? translate('ui', 'close') : translate('raid', 'resume'));
    reason.textContent = translate('raid', paused ? 'customMatchPaused' : 'onlineMenu');
    reason.hidden = !online;
    options.refresh();
    if (!panel.open) panel.showModal();
    close.focus({ preventScroll: true });
  }
  function setMatchPause(active: boolean, canPause: boolean) {
    paused = active;
    matchPause.hidden = !canPause;
    matchPause.textContent = translate('raid', active ? 'resumeCustomMatch' : 'pauseCustomMatch');
    reason.textContent = translate('raid', active ? 'customMatchPaused' : 'onlineMenu');
  }
  return { show, hide, isOpen: () => panel.open, setMatchPause };
}
