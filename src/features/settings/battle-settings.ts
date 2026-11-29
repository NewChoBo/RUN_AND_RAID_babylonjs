import { uiText as t } from '../../content/locales/ui.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import {
  audioVolume,
  graphicsLevels,
  graphicsQuality,
  musicVolume,
  setAudioEnabled,
  setAudioVolume,
  setGraphicsQuality,
  setMusicEnabled,
  setMusicVolume,
} from '../../platform/browser/device/battle-settings.ts';
import { button, element } from '../../ui/elements.ts';
import { setButtonIcon, uiIcon } from '../../ui/icons.ts';
import './battle-settings.css';

const qualityLabels = {
  low: ['qualityLow', 'qualityLowEffects'],
  medium: ['qualityMedium', 'qualityMediumEffects'],
  high: ['qualityHigh', 'qualityHighEffects'],
} as const;

function volumeControl(
  parent: HTMLElement,
  id: string,
  label: string,
  current: () => number,
  setEnabled: (on: boolean) => void,
  setVolume: (percent: number) => void,
) {
  const row = element('div', parent);
  row.className = 'battle-volume';
  const volumeLabel = element('label', row, label);
  const value = element('span', row);
  value.setAttribute('aria-hidden', 'true');
  const track = element('div', row);
  const muteLabel = element('label', track);
  muteLabel.className = 'battle-speaker';
  const enabled = element('input', muteLabel);
  enabled.type = 'checkbox';
  enabled.id = id;
  enabled.setAttribute('aria-label', label);
  muteLabel.append(uiIcon('sound'), uiIcon('muted'));
  const slider = element('input', track);
  slider.type = 'range';
  slider.id = enabled.id + '-volume';
  volumeLabel.htmlFor = slider.id;
  slider.min = '0';
  slider.max = '100';
  slider.step = '1';
  function refresh() {
    const percent = current();
    enabled.checked = percent > 0;
    slider.value = String(percent);
    value.textContent = percent + '%';
    slider.setAttribute('aria-valuetext', value.textContent);
  }
  enabled.onchange = () => {
    setEnabled(enabled.checked);
    refresh();
  };
  slider.oninput = () => {
    setVolume(slider.valueAsNumber);
    refresh();
  };
  return refresh;
}

/** Both settings windows edit the same preferences. Refresh when a window is opened. */
export function createBattleSettings(parent: HTMLElement, prefix: string) {
  const body = element('div', parent);
  body.className = 'battle-settings';
  const refreshMusic = volumeControl(
    body,
    prefix + '-music',
    t('backgroundMusic'),
    musicVolume,
    setMusicEnabled,
    setMusicVolume,
  );
  const refreshEffects = volumeControl(
    body,
    prefix + '-effects',
    t('battleSounds'),
    audioVolume,
    setAudioEnabled,
    setAudioVolume,
  );
  const quality = element('div', body);
  quality.className = 'battle-quality';
  const label = element('strong', quality, t('graphics'));
  label.id = prefix + '-graphics-label';
  quality.setAttribute('role', 'group');
  quality.setAttribute('aria-labelledby', label.id);
  function change(delta: number) {
    const index = graphicsLevels.indexOf(graphicsQuality()) + delta;
    if (graphicsLevels[index]) setGraphicsQuality(graphicsLevels[index]);
    refresh();
  }
  const less = button(quality, '', () => change(-1));
  setButtonIcon(less, 'previous', t('lowerGraphics'));
  const level = element('output', quality);
  const more = button(quality, '', () => change(1));
  setButtonIcon(more, 'next', t('raiseGraphics'));
  const description = element('small', quality);
  description.id = prefix + '-graphics-effects';
  level.setAttribute('aria-describedby', description.id);
  function preferenceToggle(key: 'showPerformance' | 'hitCameraShake', text: string, id: string) {
    const label = element('label', body);
    label.className = 'battle-performance';
    element('span', label, text);
    const toggle = element('input', label);
    toggle.type = 'checkbox';
    toggle.id = prefix + '-' + id;
    toggle.onchange = () =>
      devicePreferences.set({ ...devicePreferences.get(), [key]: toggle.checked });
    return toggle;
  }
  const performanceToggle = preferenceToggle(
    'showPerformance',
    t('showMatchPerformance'),
    'performance',
  );
  const shakeToggle = preferenceToggle('hitCameraShake', t('hitCameraShake'), 'hit-shake');
  function refresh() {
    performanceToggle.checked = devicePreferences.get().showPerformance;
    shakeToggle.checked = devicePreferences.get().hitCameraShake;
    refreshMusic();
    refreshEffects();
    const current = graphicsQuality();
    const [name, effects] = qualityLabels[current];
    level.textContent = t(name);
    description.textContent = t(effects);
    less.disabled = current === 'low';
    more.disabled = current === 'high';
  }
  refresh();
  return { refresh };
}
