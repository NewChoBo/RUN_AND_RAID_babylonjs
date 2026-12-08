import { flushSync, mount } from 'svelte';
import { t } from '#content/locales/locale.ts';
import type { RaidHudSettings } from '../../platform/browser/device/preferences.ts';
import type { BattleRenderer } from '../../platform/browser/device/battle-settings.ts';
import {
  isFieldScreenHash,
  isRaidScreenHash,
  landscapeFrame,
} from '../../platform/browser/navigation/game-navigation.ts';
import { dialogHeader } from '../../ui/dialog.ts';
import SettingsDialog from './SettingsDialog.svelte';

let settings: ReturnType<typeof SettingsDialog>;

interface SettingsAction {
  label: string;
  run?: () => void;
  detail?: string;
}

export interface SettingsSession {
  dismiss: () => void;
  closeLabel: string;
  notice?: string;
  primaryAction?: SettingsAction;
  actions: readonly SettingsAction[];
  previewControls?: (key: keyof RaidHudSettings, value: number) => void;
  changeBattleRenderer?: (renderer: BattleRenderer) => Promise<void>;
  currentBattleRenderer?: () => BattleRenderer | undefined;
  /** Renderers the live session can switch to. Others stay listed but disabled. */
  battleRenderers?: readonly BattleRenderer[];
}

export function openSettings(session?: SettingsSession) {
  settings.open(session);
}

export function updateSessionSettings(session: SettingsSession) {
  settings.update(session);
}

export function closeSessionSettings(dismiss: SettingsSession['dismiss']) {
  settings.close(dismiss);
}

export function sessionSettingsOpen(dismiss: SettingsSession['dismiss']) {
  return settings?.isOpen(dismiss) ?? false;
}

export function installSettings(isMatchmaking: () => boolean) {
  const dialog = document.querySelector<HTMLDialogElement>('#game-settings')!;
  const display = landscapeFrame()?.ownerDocument ?? document;
  const { header } = dialogHeader(dialog, t('ui', 'settings'), {
    titleId: 'settings-heading',
    autofocusClose: true,
    onClose: () => settings.dismiss(),
  });
  settings = flushSync(() =>
    mount(SettingsDialog, {
      target: dialog,
      props: {
        dialog,
        closeButton: header.querySelector('button')!,
        display,
        sessionActive: () =>
          isRaidScreenHash(location.hash) || isFieldScreenHash(location.hash) || isMatchmaking(),
      },
    }),
  );
  document.querySelector<HTMLButtonElement>(
    '.lobby-toolbar [aria-controls="game-settings"]',
  )!.onclick = () => openSettings();
}
