import { raidText } from '../../content/locales/run-and-raid.ts';
import { RAID_CONTROL_RANGES } from '../../content/raid/battle/controls.ts';
import {
  devicePreferences,
  type RaidHudSettings,
} from '../../platform/browser/device/preferences.ts';
import { element } from '../../ui/elements.ts';

const sliders = [
  ['raidSkillSize', 'skillSize', (value: number) => `${value}%`],
  ['raidHudPadding', 'hudPadding', (value: number) => `${value}px`],
  ['sensitivity', 'aimSensitivity', (value: number) => `${Math.round(value * 100)}%`],
] as const;

export function createControlSettings(
  parent: HTMLElement,
  preview?: (key: keyof RaidHudSettings, value: number) => void,
) {
  const refresh = sliders.map(([key, label, format]) => {
    const row = element('label', parent);
    row.className = 'raid-hud-range';
    element('span', row, raidText(label));
    const slider = element('input', row);
    const limits = RAID_CONTROL_RANGES[key];
    slider.type = 'range';
    slider.min = String(limits.min);
    slider.max = String(limits.max);
    slider.step = String(limits.step);
    const readout = element('span', row);
    readout.setAttribute('aria-hidden', 'true');
    function paint() {
      const value = slider.valueAsNumber;
      readout.textContent = format(value);
      slider.setAttribute('aria-valuetext', readout.textContent);
      preview?.(key, value);
    }
    slider.oninput = paint;
    slider.onchange = () =>
      devicePreferences.set({ ...devicePreferences.get(), [key]: slider.valueAsNumber });
    return () => {
      slider.value = String(devicePreferences.get()[key]);
      paint();
    };
  });
  return () => refresh.forEach((apply) => apply());
}
