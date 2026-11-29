export const graphicsLevels = ['low', 'medium', 'high'] as const;
export type GraphicsLevel = (typeof graphicsLevels)[number];
export type GraphicsStyle = 'classic' | 'enhanced';
export interface GraphicsSettings {
  quality: GraphicsLevel;
  style: GraphicsStyle;
}

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Still applies for this session. */
  }
}
function createVolumePreference(key: string, defaultVolume: number) {
  const saved = Number(read(key + '.volume') ?? defaultVolume);
  let volume = Number.isFinite(saved) && saved > 0 && saved <= 100 ? saved : defaultVolume;
  let enabled = read(key) !== 'off';
  const current = () => (enabled ? volume : 0);
  const listeners = new Set<(percent: number) => void>();
  function update(on: boolean, level: number) {
    const previous = current();
    if (volume !== level) write(key + '.volume', String(level));
    if (enabled !== on) write(key, on ? 'on' : 'off');
    enabled = on;
    volume = level;
    if (previous !== current()) for (const apply of listeners) apply(current());
  }
  return {
    current,
    setEnabled: (on: boolean) => update(on, volume),
    setVolume(percent: number) {
      if (!Number.isFinite(percent)) return;
      const value = Math.max(0, Math.min(100, Math.round(percent)));
      update(value > 0, value || volume);
    },
    observe(apply: (percent: number) => void) {
      listeners.add(apply);
      apply(current());
      return () => listeners.delete(apply);
    },
  };
}

export const {
  current: audioVolume,
  setEnabled: setAudioEnabled,
  setVolume: setAudioVolume,
} = createVolumePreference('run-and-raid.audio.effects', 100);
export const {
  current: musicVolume,
  setEnabled: setMusicEnabled,
  setVolume: setMusicVolume,
  observe: observeMusicVolume,
} = createVolumePreference('run-and-raid.audio.music', 35);

const graphicsKey = 'run-and-raid.graphics';
const styleKey = 'run-and-raid.graphics.style';
let stored = read(graphicsKey);
if (stored === 'ultra') {
  stored = 'high';
  write(graphicsKey, stored);
}
const qualityListeners = new Set<(level: GraphicsLevel) => void>();
let quality: GraphicsLevel =
  graphicsLevels.find((level) => level === stored) ??
  (globalThis.matchMedia?.('(pointer: coarse)').matches ? 'medium' : 'high');
export const graphicsQuality = () => quality;
let style: GraphicsStyle = read(styleKey) === 'enhanced' ? 'enhanced' : 'classic';
const graphicsListeners = new Set<(settings: GraphicsSettings) => void>();
export const graphicsStyle = () => style;
export function observeGraphicsSettings(apply: (settings: GraphicsSettings) => void) {
  apply({ quality, style });
  graphicsListeners.add(apply);
  return () => graphicsListeners.delete(apply);
}
export const usesEnhancedMaterials = ({ quality, style }: GraphicsSettings) =>
  style === 'enhanced' && quality !== 'low';

function refreshGraphics() {
  for (const apply of graphicsListeners) apply({ quality, style });
}
export function setGraphicsStyle(next: GraphicsStyle) {
  if (next === style) return;
  style = next;
  write(styleKey, style);
  refreshGraphics();
}
export function observeGraphicsQuality(apply: (level: GraphicsLevel) => void) {
  apply(quality);
  qualityListeners.add(apply);
  return () => qualityListeners.delete(apply);
}
export function setGraphicsQuality(level: GraphicsLevel) {
  write(graphicsKey, level);
  if (level === quality) return;
  quality = level;
  for (const apply of qualityListeners) apply(level);
  refreshGraphics();
}
