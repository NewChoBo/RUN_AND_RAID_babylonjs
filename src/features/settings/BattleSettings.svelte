<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { t } from '#content/locales/locale.ts';
  import type { TranslationKey } from '#content/locales/resources.ts';
  import { CONTROL_RANGES } from '#content/combat/control-ranges.ts';
  import {
    devicePreferences,
    skillAimModes,
    type InputSettings,
    type HudSettings,
  } from '../../platform/browser/device/preferences.ts';
  import {
    audioVolume,
    battleRenderer,
    fpsLimits,
    graphicsApis,
    graphicsDetailChoices,
    graphicsLevels,
    graphicsSettings,
    graphicsStrengths,
    musicVolume,
    observeAudioVolume,
    observeGraphicsSettings,
    observeMusicVolume,
    resolutionScales,
    setAudioEnabled,
    setAudioVolume,
    setFpsLimit,
    setGraphicsApi,
    setGraphicsDetail,
    setGraphicsQuality,
    setGraphicsStrength,
    setMusicEnabled,
    setMusicVolume,
    type BattleRenderer,
    type GraphicsApi,
  } from '../../platform/browser/device/battle-settings.ts';
  import { rendererGraphics } from '../../platform/browser/rendering/battle-renderer.ts';
  import { battlePixelRatio } from '../../platform/browser/rendering/battle-pixel-ratio.ts';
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
    renderer = battleRenderer(),
  }: {
    prefix: string;
    /** The renderer whose supported features the graphics tab shows. */
    renderer?: BattleRenderer;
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
    low: 'qualityLow',
    medium: 'qualityMedium',
    high: 'qualityHigh',
  } as const;
  const skillAimLabels = { pad: 'skillAimPad', drag: 'skillAimDrag' } as const;
  const strengthLabels = {
    off: 'graphicsStrengthOff',
    weak: 'graphicsStrengthWeak',
    medium: 'graphicsStrengthMedium',
    strong: 'graphicsStrengthStrong',
  } as const;
  const choiceLabels: Record<string, TranslationKey<'ui'>> = {
    ...strengthLabels,
    near: 'shadowsNear',
    wide: 'shadowsWide',
    plain: 'metalsPlain',
    polished: 'metalsPolished',
    reflective: 'metalsReflective',
  };
  const detailLabels = {
    shadows: 'featureShadows',
    postProcessing: 'featurePostProcessing',
    antialiasing: 'featureAntialiasing',
    grading: 'featureGrading',
    rimLight: 'featureRimLight',
    surfaceRelief: 'featureSurfaceRelief',
    characterFinish: 'featureCharacterFinish',
    metals: 'featureMetals',
  } as const;
  const detailItems = Object.entries(graphicsDetailChoices) as [
    keyof typeof detailLabels,
    readonly (string | boolean)[],
  ][];
  const apiLabels: Record<GraphicsApi, string> = { webgpu: 'WebGPU', webgl: 'WebGL' };

  let preferences = $state.raw(devicePreferences.get());
  let drafts = $state<Partial<HudSettings>>({});
  let graphics = $state.raw(graphicsSettings());
  const quality = $derived(graphics.quality);
  const support = $derived(rendererGraphics(renderer));
  let music = $state(musicVolume());
  let effects = $state(audioVolume());
  const qualityIndex = $derived(graphicsLevels.indexOf(quality));
  const qualityName = $derived(graphics.custom ? 'graphicsCustom' : qualityLabels[quality]);
  /** The window in CSS pixels and its density, to show what each resolution draws. */
  let display = $state(readScreen());
  function readScreen() {
    return { width: innerWidth, height: innerHeight, density: devicePixelRatio || 1 };
  }
  const resolutionChoices = $derived.by(() => {
    const current = graphics.detail.resolutionScale;
    // A scale saved by an earlier version stays listed while it is chosen.
    const scales = resolutionScales.some((scale) => scale === current)
      ? resolutionScales
      : [...resolutionScales, current].sort((a, b) => b - a);
    return scales.map((scale) => {
      const ratio = battlePixelRatio(display.density, scale);
      const size = `${Math.round(display.width * ratio)}×${Math.round(display.height * ratio)}`;
      return { scale, label: `${Math.round(scale * 100)}% · ${size}` };
    });
  });

  function receivePreferences(next: InputSettings) {
    preferences = next;
    for (const [key] of controls) {
      if (drafts[key] === undefined) previewControls?.(key, next[key]);
    }
  }

  onMount(() => {
    const stopPreferences = devicePreferences.subscribe(receivePreferences);
    receivePreferences(devicePreferences.get());
    const stopGraphics = observeGraphicsSettings((next) => (graphics = next));
    const resize = () => (display = readScreen());
    addEventListener('resize', resize);
    const stopMusic = observeMusicVolume((volume) => (music = volume));
    const stopEffects = observeAudioVolume((volume) => (effects = volume));
    return () => {
      stopPreferences();
      removeEventListener('resize', resize);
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
                checked={!graphics.custom && graphics.strength === value}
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
        <small id={`${prefix}-graphics-effects`}>{t('ui', 'graphicsPresetNote')}</small>
      </div>
      <label class="settings-row">
        <span>{t('ui', 'graphicsResolution')}</span>
        <select
          class="ui-field"
          id={`${prefix}-graphics-resolution`}
          value={String(graphics.detail.resolutionScale)}
          onchange={(event) =>
            setGraphicsDetail('resolutionScale', Number(event.currentTarget.value))}
        >
          {#each resolutionChoices as { scale, label } (scale)}
            <option value={String(scale)}>{label}</option>
          {/each}
        </select>
      </label>
      <label class="settings-row">
        <span>{t('ui', 'graphicsFpsLimit')}</span>
        <select
          class="ui-field"
          value={String(graphics.fpsLimit ?? 0)}
          onchange={(event) => setFpsLimit(Number(event.currentTarget.value) || null)}
        >
          {#each fpsLimits as limit (limit)}
            <option value={String(limit ?? 0)}>
              {limit === null ? t('ui', 'graphicsFpsUnlimited') : `${limit} FPS`}
            </option>
          {/each}
        </select>
      </label>
      <label class="settings-row">
        <span>{t('ui', 'graphicsApi')}</span>
        <select
          class="ui-field"
          value={graphics.api}
          disabled={support.apis.length === 0}
          aria-describedby={`${prefix}-graphics-api-note`}
          onchange={(event) => setGraphicsApi(event.currentTarget.value as GraphicsApi | 'auto')}
        >
          <option value="auto">{t('ui', 'graphicsApiAuto')}</option>
          {#each graphicsApis as api (api)}
            <option value={api} disabled={!support.apis.includes(api)}>{apiLabels[api]}</option>
          {/each}
        </select>
      </label>
      <p class="battle-settings-note" id={`${prefix}-graphics-api-note`}>
        {t('ui', 'graphicsApiNote')}
      </p>
      <details class="battle-details">
        <summary>{t('ui', 'graphicsDetails')}</summary>
        {#each detailItems as [key, choices] (key)}
          {@const supported = support.features.includes(key)}
          {@const value = graphics.detail[key]}
          {#if typeof value === 'boolean'}
            <label
              class="battle-performance"
              title={supported ? undefined : t('ui', 'graphicsUnsupported')}
            >
              <span>{t('ui', detailLabels[key])}</span>
              <input
                type="checkbox"
                id={`${prefix}-detail-${key}`}
                checked={value}
                disabled={!supported}
                onchange={(event) => setGraphicsDetail(key, event.currentTarget.checked)}
              />
            </label>
          {:else}
            <label
              class="settings-row"
              title={supported ? undefined : t('ui', 'graphicsUnsupported')}
            >
              <span>{t('ui', detailLabels[key])}</span>
              <select
                class="ui-field"
                id={`${prefix}-detail-${key}`}
                {value}
                disabled={!supported}
                onchange={(event) =>
                  setGraphicsDetail(key, event.currentTarget.value as typeof value)}
              >
                {#each choices as choice (choice)}
                  <option value={choice}>{t('ui', choiceLabels[String(choice)]!)}</option>
                {/each}
              </select>
            </label>
          {/if}
        {/each}
        {#if support.features.length < detailItems.length}
          <p class="battle-settings-note">{t('ui', 'graphicsUnsupported')}</p>
        {/if}
      </details>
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
