import { translate } from '#content/locales/locale.ts';
import {
  isRaidScreenHash,
  landscapeFrame,
} from '../../platform/browser/navigation/game-navigation.ts';
import { installLanguagePicker } from '../../platform/browser/device/ui-language.ts';
import { createBattleSettings } from './battle-settings.ts';

const dialog = document.querySelector<HTMLDialogElement>('#game-settings')!;
const toggle = dialog.querySelector<HTMLButtonElement>('#settings-fullscreen')!;
const status = dialog.querySelector<HTMLElement>('#settings-status')!;
const language = dialog.querySelector<HTMLSelectElement>('#settings-language')!;
const languageNote = dialog.querySelector<HTMLElement>('#settings-language-note')!;
const display = landscapeFrame()?.ownerDocument ?? document;
let switching = false;
let battleSettings: ReturnType<typeof createBattleSettings>;
let sessionActive = () => isRaidScreenHash(location.hash);

function updateDisplay() {
  const active = Boolean(display.fullscreenElement);
  toggle.textContent = translate('ui', active ? 'exitFullscreen' : 'enterFullscreen');
  toggle.disabled = switching || (!active && !display.fullscreenEnabled);
  if (!active && !display.fullscreenEnabled)
    status.textContent = translate('startup', 'fullscreenUnavailable');
}

export function openSettings() {
  battleSettings.refresh();
  status.textContent = '';
  languageNote.hidden = !sessionActive();
  if (languageNote.hidden) language.removeAttribute('aria-describedby');
  else language.setAttribute('aria-describedby', languageNote.id);
  updateDisplay();
  dialog.showModal();
  return dialog;
}

export function installSettings(isMatchmaking: () => boolean) {
  sessionActive = () => isRaidScreenHash(location.hash) || isMatchmaking();
  document.querySelector<HTMLButtonElement>(
    '.lobby-toolbar [aria-controls="game-settings"]',
  )!.onclick = openSettings;
  installLanguagePicker(language, sessionActive);
  const body = dialog.querySelector<HTMLElement>('.settings-body')!;
  battleSettings = createBattleSettings(body, 'settings');
  body.append(languageNote);
  battleSettings.graphics.prepend(dialog.querySelector('#settings-display')!, status);
  toggle.onclick = async () => {
    switching = toggle.disabled = true;
    status.textContent = '';
    try {
      if (display.fullscreenElement) await display.exitFullscreen();
      else await display.documentElement.requestFullscreen();
    } catch {
      status.textContent = translate('ui', 'fullscreenFailed');
    } finally {
      switching = false;
      updateDisplay();
    }
  };
  // Native dialog shortcuts stay within settings when the match is paused.
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  window.addEventListener('hashchange', () => dialog.close());
  const observe = () => display.addEventListener('fullscreenchange', updateDisplay);
  observe();
  window.addEventListener('pageshow', observe);
  window.addEventListener('pagehide', () =>
    display.removeEventListener('fullscreenchange', updateDisplay),
  );
}
