import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTROL_RANGES } from '../../../src/content/combat/control-ranges.ts';
import {
  createPreferences,
  sanitizePreferences,
  STORAGE_KEY,
} from '../../../src/platform/browser/device/preferences.ts';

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
  const { min, max, defaultValue } = CONTROL_RANGES.sensitivity;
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
  const settings = await import('../../../src/platform/browser/device/battle-settings.ts');
  assert.equal(settings.audioVolume(), 0);
  assert.equal(settings.graphicsStrength(), 'weak');
  assert.equal(settings.battleRenderer(), 'babylon');
  assert.equal(settings.setBattleRenderer('babylon-lite'), 'babylon-lite');
  // Unity and Unreal are stored preferences; the shared selection decides whether a stage can use them.
  assert.equal(settings.setBattleRenderer('unity'), 'unity');
  assert.equal(settings.setBattleRenderer('unreal'), 'unreal');
  assert.equal(settings.setBattleRenderer('unknown'), 'unreal');
  assert.equal(settings.setBattleRenderer('babylon-lite'), 'babylon-lite');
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
    await import('../../../src/platform/browser/device/battle-settings.ts?legacyStyle');
  assert.equal(legacyStyle.graphicsStrength(), 'strong');
  assert.equal(legacyStyle.graphicsQuality(), 'medium');
  settings.setGraphicsStrength('off');
  const reloaded = await import('../../../src/platform/browser/device/battle-settings.ts?reload');
  assert.equal(reloaded.audioVolume(), 0);
  assert.equal(reloaded.musicVolume(), 0);
  assert.equal(reloaded.graphicsQuality(), 'medium');
  assert.equal(reloaded.graphicsStrength(), 'off');
  assert.equal(reloaded.battleRenderer(), 'babylon-lite');
  reloaded.setAudioEnabled(true);
  assert.equal(reloaded.audioVolume(), 37);
  assert.equal(reloaded.musicVolume(), 0);
  reloaded.setMusicEnabled(true);
  assert.equal(reloaded.musicVolume(), 62);
  const audible = await import('../../../src/platform/browser/device/battle-settings.ts?audible');
  assert.equal(audible.audioVolume(), 37);
  assert.equal(audible.musicVolume(), 62);
  assert.equal(values.get('run-and-raid.audio.voice'), 'off');
  values.set('run-and-raid.graphics.survival-renderer', 'godot');
  const unavailable =
    await import('../../../src/platform/browser/device/battle-settings.ts?unavailable');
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
  const mobile = await import('../../../src/platform/browser/device/battle-settings.ts?touch');
  assert.equal(mobile.graphicsQuality(), 'medium');
  mobile.setGraphicsQuality('high');
  assert.equal(mobile.graphicsQuality(), 'high');
  mobile.setGraphicsQuality('low');
  const saved = await import('../../../src/platform/browser/device/battle-settings.ts?saved-touch');
  assert.equal(saved.graphicsQuality(), 'low');
  values.clear();
  coarse = false;
  const desktop = await import('../../../src/platform/browser/device/battle-settings.ts?mouse');
  assert.equal(desktop.graphicsQuality(), 'high');
  coarse = true;
  values.set('run-and-raid.graphics', 'ultra');
  const migrated =
    await import('../../../src/platform/browser/device/battle-settings.ts?retired-ultra');
  assert.deepEqual(migrated.graphicsLevels, ['low', 'medium', 'high']);
  assert.equal(migrated.graphicsQuality(), 'high');
  assert.equal(values.get('run-and-raid.graphics'), 'high');
});

test('changing one detail shows the preset as custom until a preset is chosen again', async (t) => {
  const values = new Map([
    ['run-and-raid.graphics', 'high'],
    ['run-and-raid.graphics.strength', 'weak'],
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
  const settings = await import('../../../src/platform/browser/device/battle-settings.ts?detail');
  const seen = [];
  const stop = settings.observeGraphicsSettings((next) => seen.push(next));
  assert.equal(seen[0].custom, false);
  assert.equal(seen[0].detail.shadows, 'near');
  assert.equal(seen[0].resolution, 'auto');

  settings.setGraphicsDetail('shadows', 'off');
  settings.setGraphicsDetail('rimLight', false);
  settings.setGraphicsDetail('metals', 'shiny');
  assert.equal(settings.graphicsSettings().custom, true);
  assert.equal(settings.graphicsSettings().detail.shadows, 'off');
  assert.equal(settings.graphicsSettings().detail.metals, 'reflective');
  // The resolution is chosen apart from the preset, so it never makes the preset custom.
  settings.setRenderResolution(0.75);
  settings.setRenderResolution(2);
  assert.equal(settings.graphicsSettings().resolution, 0.75);

  const reloaded =
    await import('../../../src/platform/browser/device/battle-settings.ts?detail-reload');
  assert.equal(reloaded.graphicsSettings().custom, true);
  assert.equal(reloaded.graphicsSettings().detail.shadows, 'off');

  // Setting an item back to the preset's value leaves only the other change.
  settings.setGraphicsDetail('shadows', 'near');
  assert.equal(settings.graphicsSettings().custom, true);
  settings.setGraphicsDetail('rimLight', true);
  assert.equal(settings.graphicsSettings().custom, false);
  assert.equal(settings.graphicsSettings().resolution, 0.75);

  settings.setGraphicsDetail('rimLight', false);
  settings.setGraphicsStrength('strong');
  assert.equal(settings.graphicsSettings().custom, false);
  assert.equal(settings.graphicsSettings().detail.rimLight, true);
  assert.equal(settings.graphicsSettings().detail.shadows, 'wide');

  settings.setFpsLimit(60);
  settings.setFpsLimit(75);
  settings.setGraphicsApi('webgl');
  settings.setGraphicsApi('vulkan');
  stop();
  const kept = await import('../../../src/platform/browser/device/battle-settings.ts?fps');
  assert.equal(kept.graphicsSettings().fpsLimit, 60);
  assert.equal(kept.graphicsSettings().api, 'webgl');
  assert.equal(kept.graphicsSettings().resolution, 0.75);
  assert.equal(seen.at(-1).api, 'webgl');
  // Reading the settings again without a change returns the same object.
  assert.equal(kept.graphicsSettings(), kept.graphicsSettings());
  kept.setFpsLimit(null);
  kept.setRenderResolution('auto');
  const reset = await import('../../../src/platform/browser/device/battle-settings.ts?reset');
  assert.equal(reset.graphicsSettings().fpsLimit, null);
  assert.equal(reset.graphicsSettings().resolution, 'auto');
});

test('saved details that are broken, unknown or equal to the preset are left out', async (t) => {
  const values = new Map([
    ['run-and-raid.graphics', 'high'],
    ['run-and-raid.graphics.strength', 'weak'],
    // An earlier version kept the resolution with the details.
    [
      'run-and-raid.graphics.detail',
      JSON.stringify({
        toString: 'x',
        shadows: 'near',
        metals: 'polished',
        grading: 'loud',
        resolutionScale: 0.8,
      }),
    ],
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
  const saved = await import('../../../src/platform/browser/device/battle-settings.ts?saved');
  const settings = saved.graphicsSettings();
  // `shadows: near` is what the preset sets, so only the metals differ.
  assert.equal(settings.custom, true);
  assert.equal(settings.detail.shadows, 'near');
  assert.equal(settings.detail.metals, 'polished');
  assert.equal(settings.detail.grading, 'weak');
  assert.equal(settings.resolution, 0.8);

  values.set('run-and-raid.graphics.detail', '{not json');
  values.set('run-and-raid.graphics.resolution', 'auto');
  const broken = await import('../../../src/platform/browser/device/battle-settings.ts?broken');
  assert.equal(broken.graphicsSettings().custom, false);
  assert.equal(broken.graphicsSettings().resolution, 'auto');

  values.set('run-and-raid.graphics.detail', '["shadows"]');
  values.set('run-and-raid.graphics.resolution', '0.2');
  const odd = await import('../../../src/platform/browser/device/battle-settings.ts?odd');
  assert.equal(odd.graphicsSettings().custom, false);
  assert.equal(odd.graphicsSettings().resolution, 'auto');
});
