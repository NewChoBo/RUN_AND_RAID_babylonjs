import { translate } from '#content/locales/locale.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import {
  audioVolume,
  graphicsLevels,
  graphicsQuality,
  graphicsStrength,
  graphicsStrengths,
  musicVolume,
  setAudioEnabled,
  setAudioVolume,
  setGraphicsQuality,
  setGraphicsStrength,
  setMusicEnabled,
  setMusicVolume,
} from '../../platform/browser/device/battle-settings.ts';
import { element, uiButton } from '../../ui/elements.ts';
import { createControlSettings } from './control-settings.ts';
import { createSettingsTabs } from './settings-tabs.ts';
import { setButtonIcon, uiIcon } from '../../ui/icons.ts';
import './battle-settings.css';

const qualityLabels = {
  low: ['qualityLow', 'qualityLowEffects', 'enhancedLowEffects'],
  medium: ['qualityMedium', 'qualityMediumEffects', 'enhancedMediumEffects'],
  high: ['qualityHigh', 'qualityHighEffects', 'enhancedHighEffects'],
} as const;
const strengthLabels = {
  off: 'graphicsStrengthOff',
  weak: 'graphicsStrengthWeak',
  medium: 'graphicsStrengthMedium',
  strong: 'graphicsStrengthStrong',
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
export function createBattleSettings(
  parent: HTMLElement,
  prefix: string,
  previewControls?: Parameters<typeof createControlSettings>[1],
) {
  const { controls, graphics, audio } = createSettingsTabs(parent, prefix);
  const refreshControls = createControlSettings(controls, previewControls);
  const refreshMusic = volumeControl(
    audio,
    prefix + '-music',
    translate('ui', 'backgroundMusic'),
    musicVolume,
    setMusicEnabled,
    setMusicVolume,
  );
  const refreshEffects = volumeControl(
    audio,
    prefix + '-effects',
    translate('ui', 'battleSounds'),
    audioVolume,
    setAudioEnabled,
    setAudioVolume,
  );
  const strengthField = element('fieldset', graphics);
  strengthField.className = 'graphics-strength';
  element('legend', strengthField, translate('ui', 'graphicsEffectStrength'));
  const choices = element('div', strengthField);
  const strengthInputs = graphicsStrengths.map((strength) => {
    const label = element('label', choices);
    label.className = 'ui-choice';
    const input = element('input', label);
    input.type = 'radio';
    input.name = `${prefix}-graphics-strength`;
    input.value = strength;
    element('span', label, translate('ui', strengthLabels[strength]));
    input.onchange = () => {
      setGraphicsStrength(strength);
      refresh();
    };
    return input;
  });
  const quality = element('div', graphics);
  quality.className = 'battle-quality';
  const label = element('strong', quality, translate('ui', 'graphicsQuality'));
  label.id = prefix + '-graphics-label';
  quality.setAttribute('role', 'group');
  quality.setAttribute('aria-labelledby', label.id);
  function change(delta: number) {
    const index = graphicsLevels.indexOf(graphicsQuality()) + delta;
    if (graphicsLevels[index]) setGraphicsQuality(graphicsLevels[index]);
    refresh();
  }
  const less = uiButton('', { action: () => change(-1), variant: 'plain' });
  quality.append(less);
  setButtonIcon(less, 'previous', translate('ui', 'lowerGraphics'));
  const level = element('output', quality);
  const more = uiButton('', { action: () => change(1), variant: 'plain' });
  quality.append(more);
  setButtonIcon(more, 'next', translate('ui', 'raiseGraphics'));
  const description = element('small', quality);
  description.id = prefix + '-graphics-effects';
  level.setAttribute('aria-describedby', description.id);
  function preferenceToggle(key: 'showPerformance' | 'hitCameraShake', text: string, id: string) {
    const label = element('label', graphics);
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
    translate('ui', 'showMatchPerformance'),
    'performance',
  );
  const shakeToggle = preferenceToggle(
    'hitCameraShake',
    translate('ui', 'hitCameraShake'),
    'hit-shake',
  );
  function refresh() {
    performanceToggle.checked = devicePreferences.get().showPerformance;
    shakeToggle.checked = devicePreferences.get().hitCameraShake;
    refreshMusic();
    refreshEffects();
    refreshControls();
    const current = graphicsQuality();
    const strength = graphicsStrength();
    const [name, effects, enhanced] = qualityLabels[current];
    for (const input of strengthInputs) input.checked = input.value === strength;
    level.textContent = translate('ui', name);
    description.textContent = translate('ui', strength === 'off' ? effects : enhanced);
    less.disabled = current === 'low';
    more.disabled = current === 'high';
  }
  refresh();
  return { refresh, graphics };
}
