import {
  graphicsApis,
  graphicsLevels,
  graphicsStrengthScale,
  graphicsStrengths,
  metalModes,
  shadowModes,
  type GraphicsApi,
  type GraphicsFeature,
  type GraphicsLevel,
  type GraphicsStrength,
} from '@run-and-raid/engine-core/contract/options.ts';
import {
  graphicsPreset,
  type GraphicsDetail,
} from '@run-and-raid/engine-core/runtime/graphics-preset.ts';
import { unityDesktop } from '../rendering/native-shell.ts';

export const defaultBattleRenderer = unityDesktop ? 'unity' : 'babylon';
export {
  graphicsApis,
  graphicsLevels,
  graphicsStrengthScale,
  graphicsStrengths,
  type GraphicsApi,
  type GraphicsDetail,
  type GraphicsLevel,
  type GraphicsStrength,
};
export const battleRenderers = ['babylon', 'babylon-lite', 'unity'] as const;
export type BattleRenderer = (typeof battleRenderers)[number];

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
const detailKey = 'run-and-raid.graphics.detail';
const fpsKey = 'run-and-raid.graphics.fps';
const apiKey = 'run-and-raid.graphics.api';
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
let quality: GraphicsLevel =
  graphicsLevels.find((level) => level === stored) ??
  (globalThis.matchMedia?.('(pointer: coarse)').matches ? 'medium' : 'high');
const savedStrength = read(strengthKey);
const legacyStyle = read('run-and-raid.graphics.style');
let strength: GraphicsStrength =
  graphicsStrengths.find((level) => level === savedStrength) ??
  (legacyStyle === 'enhanced' ? 'strong' : legacyStyle === 'classic' ? 'off' : 'weak');

/** The choices each detail item allows. A number item is a range. */
const detailChoices = {
  shadows: shadowModes,
  postProcessing: [false, true],
  antialiasing: [false, true],
  grading: graphicsStrengths,
  rimLight: [false, true],
  surfaceRelief: graphicsStrengths,
  characterFinish: graphicsStrengths,
  metals: metalModes,
} as const satisfies { [K in GraphicsFeature]: readonly GraphicsDetail[K][] };
export const graphicsDetailChoices = detailChoices;
export const resolutionScaleRange = { min: 0.5, max: 1 } as const;
/** The render resolutions the settings offer, as scales of the screen's own resolution. */
export const resolutionScales = [1, 0.9, 0.8, 0.75, 0.67, 0.6, 0.5] as const;
export const fpsLimits = [null, 30, 60, 120, 144] as const;
export type GraphicsDetailKey = keyof GraphicsDetail;

function validDetail(key: string, value: unknown): value is GraphicsDetail[GraphicsDetailKey] {
  if (key === 'resolutionScale')
    return (
      typeof value === 'number' &&
      value >= resolutionScaleRange.min &&
      value <= resolutionScaleRange.max
    );
  const choices = (detailChoices as Record<string, readonly unknown[]>)[key];
  return !!choices?.includes(value);
}
function readOverrides(): Partial<GraphicsDetail> {
  try {
    const saved: unknown = JSON.parse(read(detailKey) ?? '{}');
    if (!saved || typeof saved !== 'object') return {};
    return Object.fromEntries(
      Object.entries(saved).filter(([key, value]) => validDetail(key, value)),
    ) as Partial<GraphicsDetail>;
  } catch {
    return {};
  }
}
/** Items the player set apart from the preset. */
let overrides = readOverrides();
const savedFps = Number(read(fpsKey));
let fpsLimit: number | null = fpsLimits.find((limit) => limit === savedFps) ?? null;
const savedApi = read(apiKey);
let api: GraphicsApi | 'auto' = graphicsApis.find((value) => value === savedApi) ?? 'auto';

export interface GraphicsSettings {
  /** The preset the details start from. */
  quality: GraphicsLevel;
  strength: GraphicsStrength;
  /** Whether the player changed an item the preset sets. */
  custom: boolean;
  /** The preset with the player's changes. */
  detail: GraphicsDetail;
  fpsLimit: number | null;
  api: GraphicsApi | 'auto';
}
export function graphicsSettings(): GraphicsSettings {
  return {
    quality,
    strength,
    custom: Object.keys(overrides).length > 0,
    detail: { ...graphicsPreset({ quality, strength }), ...overrides },
    fpsLimit,
    api,
  };
}
export const graphicsQuality = () => quality;
export const graphicsStrength = () => strength;
const graphicsListeners = new Set<(settings: GraphicsSettings) => void>();
export function observeGraphicsSettings(apply: (settings: GraphicsSettings) => void) {
  apply(graphicsSettings());
  graphicsListeners.add(apply);
  return () => graphicsListeners.delete(apply);
}
function refreshGraphics() {
  const settings = graphicsSettings();
  for (const apply of graphicsListeners) apply(settings);
}
function clearOverrides() {
  overrides = {};
  write(detailKey, '{}');
}
/** Choosing a preset sets every detail item again. */
export function setGraphicsStrength(next: GraphicsStrength) {
  write(strengthKey, next);
  strength = next;
  clearOverrides();
  refreshGraphics();
}
export function setGraphicsQuality(level: GraphicsLevel) {
  write(graphicsKey, level);
  quality = level;
  clearOverrides();
  refreshGraphics();
}
/** Change one item. The preset then shows as custom until an item differs from it. */
export function setGraphicsDetail<K extends GraphicsDetailKey>(key: K, value: GraphicsDetail[K]) {
  if (!validDetail(key, value)) return;
  const next = { ...overrides };
  if (graphicsPreset({ quality, strength })[key] === value) delete next[key];
  else next[key] = value;
  overrides = next;
  write(detailKey, JSON.stringify(overrides));
  refreshGraphics();
}
export function setFpsLimit(next: number | null) {
  const value = fpsLimits.find((limit) => limit === next);
  if (value === undefined || value === fpsLimit) return;
  fpsLimit = value;
  write(fpsKey, String(value ?? 0));
  refreshGraphics();
}
export function setGraphicsApi(next: GraphicsApi | 'auto') {
  const value = next === 'auto' ? next : graphicsApis.find((candidate) => candidate === next);
  if (value === undefined || value === api) return;
  api = value;
  write(apiKey, value);
  refreshGraphics();
}
