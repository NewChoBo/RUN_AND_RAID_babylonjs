import { flushSync, mount } from 'svelte';
import { t } from '#content/locales/locale.ts';
import {
  isRaidScreenHash,
  landscapeFrame,
} from '../../platform/browser/navigation/game-navigation.ts';
import { dialogHeader } from '../../ui/dialog.ts';
import SettingsDialog from './SettingsDialog.svelte';

let settings: ReturnType<typeof SettingsDialog>;

export function openSettings() {
  return settings.open();
}

export function installSettings(isMatchmaking: () => boolean) {
  const dialog = document.querySelector<HTMLDialogElement>('#game-settings')!;
  const display = landscapeFrame()?.ownerDocument ?? document;
  dialogHeader(dialog, t('ui', 'settings'), {
    titleId: 'settings-heading',
    autofocusClose: true,
  });
  settings = flushSync(() =>
    mount(SettingsDialog, {
      target: dialog,
      props: {
        dialog,
        display,
        sessionActive: () => isRaidScreenHash(location.hash) || isMatchmaking(),
      },
    }),
  );
  document.querySelector<HTMLButtonElement>(
    '.lobby-toolbar [aria-controls="game-settings"]',
  )!.onclick = openSettings;
}
