import { unityDesktop } from '../rendering/native-shell.ts';

export const defaultBattleRenderer = unityDesktop ? 'unity' : 'babylon';
export const graphicsLevels = ['low', 'medium', 'high'] as const;
export type GraphicsLevel = (typeof graphicsLevels)[number];
export const graphicsStrengths = ['off', 'weak', 'medium', 'strong'] as const;
export type GraphicsStrength = (typeof graphicsStrengths)[number];
export const battleRenderers = ['babylon', 'three', 'unity'] as const;
export type BattleRenderer = (typeof battleRenderers)[number];
export const graphicsStrengthScale = { off: 0, weak: 0.3, medium: 0.65, strong: 1 } as const;
export interface GraphicsSettings {
  quality: GraphicsLevel;
  strength: GraphicsStrength;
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
  observe: observeAudioVolume,
} = createVolumePreference('run-and-raid.audio.effects', 100);
export const {
  current: musicVolume,
  setEnabled: setMusicEnabled,
  setVolume: setMusicVolume,
  observe: observeMusicVolume,
} = createVolumePreference('run-and-raid.audio.music', 35);

const graphicsKey = 'run-and-raid.graphics';
const strengthKey = 'run-and-raid.graphics.strength';
const rendererKey = 'run-and-raid.graphics.survival-renderer';
let renderer: BattleRenderer =
  battleRenderers.find((value) => value === read(rendererKey)) ?? defaultBattleRenderer;
export const battleRenderer = () => renderer;
export function setBattleRenderer(next: unknown): BattleRenderer {
  const value = battleRenderers.find((candidate) => candidate === next);
  if (value) {
    renderer = value;
    write(rendererKey, value);
  }
  return renderer;
}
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
const savedStrength = read(strengthKey);
const legacyStyle = read('run-and-raid.graphics.style');
let strength: GraphicsStrength =
  graphicsStrengths.find((level) => level === savedStrength) ??
  (legacyStyle === 'enhanced' ? 'strong' : legacyStyle === 'classic' ? 'off' : 'weak');
const graphicsListeners = new Set<(settings: GraphicsSettings) => void>();
export const graphicsStrength = () => strength;
export function observeGraphicsSettings(apply: (settings: GraphicsSettings) => void) {
  apply({ quality, strength });
  graphicsListeners.add(apply);
  return () => graphicsListeners.delete(apply);
}
function refreshGraphics() {
  for (const apply of graphicsListeners) apply({ quality, strength });
}
export function setGraphicsStrength(next: GraphicsStrength) {
  if (next === strength) return;
  strength = next;
  write(strengthKey, strength);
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
