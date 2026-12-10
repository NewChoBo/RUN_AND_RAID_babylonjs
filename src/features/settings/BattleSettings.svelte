<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { t } from '#content/locales/locale.ts';
  import { CONTROL_RANGES } from '#content/combat/control-ranges.ts';
  import {
    devicePreferences,
    skillAimModes,
    type InputSettings,
    type HudSettings,
  } from '../../platform/browser/device/preferences.ts';
  import {
    audioVolume,
    graphicsLevels,
    graphicsQuality,
    graphicsStrength,
    graphicsStrengths,
    musicVolume,
    observeAudioVolume,
    observeGraphicsSettings,
    observeMusicVolume,
    setAudioEnabled,
    setAudioVolume,
    setGraphicsQuality,
    setGraphicsStrength,
    setMusicEnabled,
    setMusicVolume,
  } from '../../platform/browser/device/battle-settings.ts';
  import UiButton from '../../ui/UiButton.svelte';
  import UiIcon from '../../ui/UiIcon.svelte';
  import UiTabs from '../../ui/UiTabs.svelte';
  import VolumeControl from './VolumeControl.svelte';
  import './battle-settings.css';

  let {
    prefix,
    bodyClass,
    beforePanels,
    graphicsHeader,
    afterPanels,
    previewControls,
  }: {
    prefix: string;
    bodyClass: string;
    beforePanels?: Snippet;
    graphicsHeader?: Snippet;
    afterPanels?: Snippet;
    previewControls?: (key: keyof HudSettings, value: number) => void;
  } = $props();

  const tabs = (['controls', 'graphics', 'audio'] as const).map((id) => ({
    id,
    label: t('ui', id),
  }));
  const controls = [
    ['raidSkillSize', 'skillSize', (value: number) => `${value}%`],
    ['raidHudPadding', 'hudPadding', (value: number) => `${value}px`],
    ['sensitivity', 'aimSensitivity', (value: number) => `${Math.round(value * 100)}%`],
  ] as const;
  const toggles = [
    ['showPerformance', 'showMatchPerformance', 'performance'],
    ['hitCameraShake', 'hitCameraShake', 'hit-shake'],
    ['weaponTrails', 'weaponTrails', 'weapon-trails'],
  ] as const;
  const qualityLabels = {
    low: ['qualityLow', 'qualityLowEffects', 'enhancedLowEffects'],
    medium: ['qualityMedium', 'qualityMediumEffects', 'enhancedMediumEffects'],
    high: ['qualityHigh', 'qualityHighEffects', 'enhancedHighEffects'],
  } as const;
  const skillAimLabels = { pad: 'skillAimPad', drag: 'skillAimDrag' } as const;
  const strengthLabels = {
    off: 'graphicsStrengthOff',
    weak: 'graphicsStrengthWeak',
    medium: 'graphicsStrengthMedium',
    strong: 'graphicsStrengthStrong',
  } as const;

  let preferences = $state.raw(devicePreferences.get());
  let drafts = $state<Partial<HudSettings>>({});
  let quality = $state(graphicsQuality());
  let strength = $state(graphicsStrength());
  let music = $state(musicVolume());
  let effects = $state(audioVolume());
  const qualityIndex = $derived(graphicsLevels.indexOf(quality));
  const [qualityName, classicEffects, enhancedEffects] = $derived(qualityLabels[quality]);

  function receivePreferences(next: InputSettings) {
    preferences = next;
    for (const [key] of controls) {
      if (drafts[key] === undefined) previewControls?.(key, next[key]);
    }
  }

  onMount(() => {
    const stopPreferences = devicePreferences.subscribe(receivePreferences);
    receivePreferences(devicePreferences.get());
    const stopGraphics = observeGraphicsSettings((next) => {
      quality = next.quality;
      strength = next.strength;
    });
    const stopMusic = observeMusicVolume((volume) => (music = volume));
    const stopEffects = observeAudioVolume((volume) => (effects = volume));
    return () => {
      stopPreferences();
      stopGraphics();
      stopMusic();
      stopEffects();
    };
  });

  function preview(key: keyof HudSettings, value: number) {
    drafts[key] = value;
    previewControls?.(key, value);
  }

  function cancelPreview(key: keyof HudSettings) {
    if (drafts[key] === undefined) return;
    delete drafts[key];
    previewControls?.(key, preferences[key]);
  }

  export function resetPreview() {
    for (const [key] of controls) cancelPreview(key);
  }

  function saveControl(key: keyof HudSettings, value: number) {
    delete drafts[key];
    devicePreferences.set({ ...devicePreferences.get(), [key]: value });
  }

  function changeQuality(delta: number) {
    const next = graphicsLevels[qualityIndex + delta];
    if (next) setGraphicsQuality(next);
  }
</script>

<UiTabs
  {prefix}
  {tabs}
  {bodyClass}
  {beforePanels}
  {afterPanels}
  label={t('ui', 'settings')}
  panelClass="battle-settings"
>
  {#snippet panel(tab)}
    {#if tab === 'controls'}
      {#each controls as [key, label, format] (key)}
        {@const limits = CONTROL_RANGES[key]}
        {@const value = drafts[key] ?? preferences[key]}
        <label class="raid-hud-range">
          <span>{t('combat', label)}</span>
          <input
            type="range"
            min={limits.min}
            max={limits.max}
            step={limits.step}
            bind:value={
              () => drafts[key] ?? preferences[key],
              (next: number | undefined) => {
                if (next !== undefined) preview(key, next);
              }
            }
            aria-valuetext={format(value)}
            onchange={(event) => saveControl(key, event.currentTarget.valueAsNumber)}
            onpointercancel={() => cancelPreview(key)}
          />
          <span aria-hidden="true">{format(value)}</span>
        </label>
      {/each}
      <fieldset class="battle-choices">
        <legend>{t('combat', 'skillAimMode')}</legend>
        <div>
          {#each skillAimModes as value (value)}
            <label class="ui-choice">
              <input
                type="radio"
                name={`${prefix}-skill-aim`}
                {value}
                checked={preferences.skillAim === value}
                onchange={() =>
                  devicePreferences.set({ ...devicePreferences.get(), skillAim: value })}
              />
              <span>{t('combat', skillAimLabels[value])}</span>
            </label>
          {/each}
        </div>
      </fieldset>
      <label class="battle-performance">
        <span>{t('ui', 'invertLookY')}</span>
        <input
          type="checkbox"
          checked={preferences.invertLookY}
          onchange={(event) =>
            devicePreferences.set({
              ...devicePreferences.get(),
              invertLookY: event.currentTarget.checked,
            })}
        />
      </label>
    {:else if tab === 'graphics'}
      {@render graphicsHeader?.()}
      <fieldset class="battle-choices">
        <legend>{t('ui', 'graphicsEffectStrength')}</legend>
        <div>
          {#each graphicsStrengths as value (value)}
            <label class="ui-choice">
              <input
                type="radio"
                name={`${prefix}-graphics-strength`}
                {value}
                checked={strength === value}
                onchange={() => setGraphicsStrength(value)}
              />
              <span>{t('ui', strengthLabels[value])}</span>
            </label>
          {/each}
        </div>
      </fieldset>
      <div class="battle-quality" role="group" aria-labelledby={`${prefix}-graphics-label`}>
        <strong id={`${prefix}-graphics-label`}>{t('ui', 'graphicsQuality')}</strong>
        <UiButton
          variant="plain"
          class="ui-icon-button"
          aria-label={t('ui', 'lowerGraphics')}
          title={t('ui', 'lowerGraphics')}
          disabled={qualityIndex === 0}
          onclick={() => changeQuality(-1)}
        >
          <UiIcon name="previous" />
        </UiButton>
        <output aria-describedby={`${prefix}-graphics-effects`}>{t('ui', qualityName)}</output>
        <UiButton
          variant="plain"
          class="ui-icon-button"
          aria-label={t('ui', 'raiseGraphics')}
          title={t('ui', 'raiseGraphics')}
          disabled={qualityIndex === graphicsLevels.length - 1}
          onclick={() => changeQuality(1)}
        >
          <UiIcon name="next" />
        </UiButton>
        <small id={`${prefix}-graphics-effects`}>
          {t('ui', strength === 'off' ? classicEffects : enhancedEffects)}
        </small>
      </div>
      {#each toggles as [key, label, id] (key)}
        <label class="battle-performance">
          <span>{t('ui', label)}</span>
          <input
            type="checkbox"
            id={`${prefix}-${id}`}
            checked={preferences[key]}
            onchange={(event) =>
              devicePreferences.set({
                ...devicePreferences.get(),
                [key]: event.currentTarget.checked,
              })}
          />
        </label>
      {/each}
    {:else}
      <VolumeControl
        id={`${prefix}-music`}
        label={t('ui', 'backgroundMusic')}
        volume={music}
        setEnabled={setMusicEnabled}
        setVolume={setMusicVolume}
      />
      <VolumeControl
        id={`${prefix}-effects`}
        label={t('ui', 'battleSounds')}
        volume={effects}
        setEnabled={setAudioEnabled}
        setVolume={setAudioVolume}
      />
    {/if}
  {/snippet}
</UiTabs>
