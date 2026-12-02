import { t } from '#content/locales/locale.ts';
import {
  devicePreferences,
  type RaidHudSettings,
} from '../../../platform/browser/device/preferences.ts';
import {
  closeSessionSettings,
  openSettings,
  sessionSettingsOpen,
  updateSessionSettings,
  type SettingsSession,
} from '../../settings/settings.ts';

interface MenuActions {
  closeSettings(): void;
  toggleMatchPause(): void;
  leave(): void;
}

export function createRaidMenu(root: HTMLElement, actions: MenuActions) {
  let online = false;
  let paused = false;
  let canPause = false;
  const isOpen = () => sessionSettingsOpen(actions.closeSettings);

  function previewControls(key: keyof RaidHudSettings, value: number) {
    if (key === 'raidSkillSize') {
      root.style.setProperty('--skill-scale', String(value / 100));
      root.classList.toggle('large-skills', value > 100);
    } else if (key === 'raidHudPadding') {
      root.style.setProperty('--hud-padding', value + 'px');
    }
  }

  function syncHud(preferences: RaidHudSettings) {
    if (isOpen()) return;
    previewControls('raidSkillSize', preferences.raidSkillSize);
    previewControls('raidHudPadding', preferences.raidHudPadding);
  }

  devicePreferences.subscribe(syncHud);
  syncHud(devicePreferences.get());

  function session(): SettingsSession {
    return {
      dismiss: actions.closeSettings,
      closeLabel: online ? t('ui', 'close') : t('raid', 'resume'),
      notice: online ? t('raid', paused ? 'customMatchPaused' : 'onlineMenu') : undefined,
      primaryAction: canPause
        ? {
            label: t('raid', paused ? 'resumeCustomMatch' : 'pauseCustomMatch'),
            run: actions.toggleMatchPause,
          }
        : undefined,
      actions: [
        { label: t('ui', 'surrender'), detail: t('ui', 'notImplemented') },
        { label: t('ui', 'leaveMatch'), run: actions.leave },
      ],
      previewControls,
    };
  }

  return {
    show(isOnline: boolean) {
      online = isOnline;
      openSettings(session());
    },
    hide() {
      closeSessionSettings(actions.closeSettings);
    },
    isOpen,
    setMatchPause(active: boolean, canToggle: boolean) {
      if (active === paused && canToggle === canPause) return;
      paused = active;
      canPause = canToggle;
      if (isOpen()) updateSessionSettings(session());
    },
  };
}
