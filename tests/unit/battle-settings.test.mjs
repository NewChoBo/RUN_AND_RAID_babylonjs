import assert from 'node:assert/strict';
import test from 'node:test';
import { RAID_CONTROL_RANGES } from '../../src/content/raid/battle/controls.ts';
import {
  createPreferences,
  sanitizePreferences,
  STORAGE_KEY,
} from '../../src/platform/browser/device/preferences.ts';

test('the performance HUD defaults on for existing players and keeps an explicit off across reloads', () => {
  const values = new Map([
    [STORAGE_KEY, JSON.stringify({ version: 11, showPerformance: false, raidSkillSize: 125 })],
  ]);
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.equal(sanitizePreferences(null).showPerformance, true);
  const controls = createPreferences(storage);
  assert.equal(controls.get().showPerformance, true);
  assert.equal(controls.get().hitCameraShake, false);
  controls.set({ ...controls.get(), showPerformance: false, hitCameraShake: true });
  const reloaded = createPreferences(storage);
  assert.equal(reloaded.get().showPerformance, false);
  assert.equal(reloaded.get().hitCameraShake, true);
  assert.equal(reloaded.get().raidSkillSize, 125);
});

test('old controls keep their skill size and save the HUD inset across sessions', () => {
  const values = new Map([[STORAGE_KEY, JSON.stringify({ version: 11, raidSkillSize: 125 })]]);
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const controls = createPreferences(storage);
  assert.equal(controls.get().raidHudPadding, 0);
  const observed = [];
  const stop = controls.subscribe(({ raidHudPadding }) => observed.push(raidHudPadding));
  controls.set({ ...controls.get(), raidHudPadding: 19 });
  stop();
  const reloaded = createPreferences(storage);
  assert.equal(reloaded.get().raidHudPadding, 20);
  controls.set({ ...controls.get(), raidHudPadding: 8 });
  assert.deepEqual(observed, [20]);
  assert.equal(reloaded.get().raidSkillSize, 125);
  for (const [given, expected] of [
    [-10, 0],
    [30, 24],
    [Infinity, 0],
    ['12', 0],
  ])
    assert.equal(sanitizePreferences({ raidHudPadding: given }).raidHudPadding, expected);
});

test('aim pad sensitivity keeps saved gains and uses the same limits as the settings slider', () => {
  const { min, max, defaultValue } = RAID_CONTROL_RANGES.sensitivity;
  for (const [saved, expected] of [
    [undefined, defaultValue],
    [NaN, defaultValue],
    [min / 2, min],
    [max + 1, max],
    [1.67, 1.67],
  ]) {
    assert.equal(sanitizePreferences({ version: 11, sensitivity: saved }).sensitivity, expected);
  }
});

test('a legacy mute, last audible volume and graphics quality survive a reload', async (t) => {
  const values = new Map([
    ['run-and-raid.audio.effects', 'off'],
    ['run-and-raid.audio.voice', 'off'],
  ]);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const settings = await import('../../src/platform/browser/device/battle-settings.ts');
  assert.equal(settings.audioVolume(), 0);
  assert.equal(settings.graphicsStrength(), 'weak');
  assert.equal(settings.battleRenderer(), 'babylon');
  assert.equal(settings.setBattleRenderer('three'), 'three');
  // Unity is a stored preference; each mode decides whether it can use it.
  assert.equal(settings.setBattleRenderer('unity'), 'unity');
  assert.equal(settings.setBattleRenderer('unreal'), 'unity');
  assert.equal(settings.setBattleRenderer('three'), 'three');
  const musicChanges = [];
  const stop = settings.observeMusicVolume((value) => musicChanges.push(value));
  const effectsChanges = [];
  const stopEffects = settings.observeAudioVolume((value) => effectsChanges.push(value));
  settings.setAudioVolume(37);
  assert.equal(settings.audioVolume(), 37);
  settings.setMusicVolume(62);
  settings.setMusicVolume(62);
  settings.setMusicEnabled(false);
  assert.deepEqual(musicChanges, [35, 62, 0]);
  assert.equal(settings.audioVolume(), 37);
  stop();
  settings.setMusicEnabled(true);
  settings.setMusicVolume(0);
  assert.deepEqual(musicChanges, [35, 62, 0]);
  settings.setAudioVolume(0);
  stopEffects();
  assert.deepEqual(effectsChanges, [0, 37, 0]);
  settings.setGraphicsQuality('medium');
  values.set('run-and-raid.graphics.style', 'enhanced');
  const legacyStyle =
    await import('../../src/platform/browser/device/battle-settings.ts?legacyStyle');
  assert.equal(legacyStyle.graphicsStrength(), 'strong');
  assert.equal(legacyStyle.graphicsQuality(), 'medium');
  settings.setGraphicsStrength('off');
  const reloaded = await import('../../src/platform/browser/device/battle-settings.ts?reload');
  assert.equal(reloaded.audioVolume(), 0);
  assert.equal(reloaded.musicVolume(), 0);
  assert.equal(reloaded.graphicsQuality(), 'medium');
  assert.equal(reloaded.graphicsStrength(), 'off');
  assert.equal(reloaded.battleRenderer(), 'three');
  reloaded.setAudioEnabled(true);
  assert.equal(reloaded.audioVolume(), 37);
  assert.equal(reloaded.musicVolume(), 0);
  reloaded.setMusicEnabled(true);
  assert.equal(reloaded.musicVolume(), 62);
  const audible = await import('../../src/platform/browser/device/battle-settings.ts?audible');
  assert.equal(audible.audioVolume(), 37);
  assert.equal(audible.musicVolume(), 62);
  assert.equal(values.get('run-and-raid.audio.voice'), 'off');
  values.set('run-and-raid.graphics.survival-renderer', 'unreal');
  const unavailable =
    await import('../../src/platform/browser/device/battle-settings.ts?unavailable');
  assert.equal(unavailable.battleRenderer(), 'babylon');
});

test('the first graphics preset follows the primary pointer and a saved choice overrides it', async (t) => {
  const values = new Map();
  let coarse = true;
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const matchMedia = (query) => ({ matches: query === '(pointer: coarse)' && coarse });
  for (const [key, value] of Object.entries({ localStorage: storage, matchMedia })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  const mobile = await import('../../src/platform/browser/device/battle-settings.ts?touch');
  const changes = [];
  const stop = mobile.observeGraphicsQuality((level) => changes.push(level));
  mobile.setGraphicsQuality('high');
  mobile.setGraphicsQuality('high');
  stop();
  mobile.setGraphicsQuality('low');
  assert.deepEqual(changes, ['medium', 'high']);
  const saved = await import('../../src/platform/browser/device/battle-settings.ts?saved-touch');
  assert.equal(saved.graphicsQuality(), 'low');
  values.clear();
  coarse = false;
  const desktop = await import('../../src/platform/browser/device/battle-settings.ts?mouse');
  assert.equal(desktop.graphicsQuality(), 'high');
  coarse = true;
  values.set('run-and-raid.graphics', 'ultra');
  const migrated =
    await import('../../src/platform/browser/device/battle-settings.ts?retired-ultra');
  assert.deepEqual(migrated.graphicsLevels, ['low', 'medium', 'high']);
  assert.equal(migrated.graphicsQuality(), 'high');
  assert.equal(values.get('run-and-raid.graphics'), 'high');
});
