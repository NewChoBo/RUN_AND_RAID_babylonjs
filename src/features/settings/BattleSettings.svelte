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
    renderResolutions,
    setAudioEnabled,
    setAudioVolume,
    setFpsLimit,
    setGraphicsApi,
    setGraphicsDetail,
    setGraphicsQuality,
    setGraphicsStrength,
    setRenderResolution,
    setMusicEnabled,
    setMusicVolume,
    type BattleRenderer,
    type GraphicsApi,
  } from '../../platform/browser/device/battle-settings.ts';
  import { rendererGraphics } from '../../platform/browser/rendering/battle-renderer.ts';
  import type { GraphicsSettingKey } from '../../platform/browser/rendering/battle-engine.ts';
  import { webgpuSupported } from '../../platform/browser/rendering/webgpu-support.ts';
  import {
    drawnApi,
    observeActiveStage,
    type ActiveStage,
  } from '../../platform/browser/rendering/active-stage.ts';
  import {
    battlePixelRatio,
    type RenderResolution,
  } from '../../platform/browser/rendering/battle-pixel-ratio.ts';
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
    /**
     * The renderer whose supported features the graphics tab shows when no battle is on screen.
     * During a battle the tab shows what the renderer drawing it supports.
     */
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
  /** The battle on screen, whose renderer applies the settings now. */
  let stage = $state.raw<ActiveStage>();
  const drawing = $derived(stage?.renderer ?? renderer);
  /** Whether this browser can start WebGPU. Unknown until asked; WebGPU stays hidden till then. */
  let webgpu = $state(false);
  const support = $derived(rendererGraphics(drawing));
  /** The interfaces the renderer offers that this browser can start. */
  const apis = $derived(support.apis.filter((api) => api !== 'webgpu' || webgpu));
  /** Whether a change to `key` waits for the next match. */
  const waits = (key: GraphicsSettingKey) => !!stage && support.onOpen.includes(key);
  /** The interface the renderer last drew with, to tell when WebGPU fell back on WebGL. */
  const drawnWith = $derived(stage?.api ?? drawnApi(drawing));
  let music = $state(musicVolume());
  let effects = $state(audioVolume());
  /** The window in CSS pixels and its density, to show what each resolution draws. */
  let display = $state(readScreen());
  function readScreen() {
    return { width: innerWidth, height: innerHeight, density: devicePixelRatio || 1 };
  }
  const resolutionChoices = $derived.by(() => {
    const current = graphics.resolution;
    // A scale saved by an earlier version stays listed while it is chosen.
    const choices: RenderResolution[] = renderResolutions.some((choice) => choice === current)
      ? [...renderResolutions]
      : [...renderResolutions, current].sort((a, b) =>
          a === 'auto' ? -1 : b === 'auto' ? 1 : b - a,
        );
    return choices.map((choice) => {
      const ratio = battlePixelRatio(display, choice);
      const size = `${Math.round(display.width * ratio)}×${Math.round(display.height * ratio)}`;
      const name =
        choice === 'auto' ? t('ui', 'graphicsResolutionAuto') : `${Math.round(choice * 100)}%`;
      return { value: String(choice), label: `${name} · ${size}` };
    });
  });
  /** The API to show: one the renderer cannot use shows as automatic. */
  const shownApi = $derived(
    graphics.api !== 'auto' && apis.includes(graphics.api) ? graphics.api : 'auto',
  );
  const apiNote = $derived.by((): TranslationKey<'ui'> => {
    if (support.apis.length === 0) return 'graphicsUnsupported';
    // Where the browser has no WebGPU the choice is hidden; a saved one draws with WebGL quietly.
    if (graphics.api === 'webgpu' && webgpu && drawnWith === 'webgl') return 'graphicsApiFallback';
    return stage ? 'graphicsNextMatch' : 'graphicsApiNote';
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
    const stopStage = observeActiveStage((next) => (stage = next));
    void webgpuSupported().then((supported) => (webgpu = supported));
    const resize = () => (display = readScreen());
    addEventListener('resize', resize);
    const stopMusic = observeMusicVolume((volume) => (music = volume));
    const stopEffects = observeAudioVolume((volume) => (effects = volume));
    return () => {
      stopPreferences();
      removeEventListener('resize', resize);
      stopGraphics();
      stopStage();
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

  function changeQuality(value: string) {
    const next = graphicsLevels.find((level) => level === value);
    if (next) setGraphicsQuality(next);
  }

  function changeResolution(value: string) {
    setRenderResolution(value === 'auto' ? 'auto' : Number(value));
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
      <label class="settings-row">
        <span>{t('ui', 'graphicsQuality')}</span>
        <select
          class="ui-field"
          id={`${prefix}-graphics-quality`}
          value={graphics.custom ? 'custom' : graphics.quality}
          aria-describedby={`${prefix}-graphics-effects`}
          onchange={(event) => changeQuality(event.currentTarget.value)}
        >
          {#each graphicsLevels as level (level)}
            <option value={level}>{t('ui', qualityLabels[level])}</option>
          {/each}
          {#if graphics.custom}
            <option value="custom" disabled>{t('ui', 'graphicsCustom')}</option>
          {/if}
        </select>
      </label>
      <p class="battle-settings-note" id={`${prefix}-graphics-effects`}>
        {t('ui', 'graphicsPresetNote')}
      </p>
      <label class="settings-row">
        <span>{t('ui', 'graphicsResolution')}</span>
        <select
          class="ui-field"
          id={`${prefix}-graphics-resolution`}
          value={String(graphics.resolution)}
          onchange={(event) => changeResolution(event.currentTarget.value)}
        >
          {#each resolutionChoices as { value, label } (value)}
            <option {value}>{label}</option>
          {/each}
        </select>
      </label>
      {#if waits('resolution')}
        <p class="battle-settings-note">{t('ui', 'graphicsNextMatch')}</p>
      {/if}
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
          id={`${prefix}-graphics-api`}
          value={shownApi}
          disabled={apis.length === 0}
          aria-describedby={`${prefix}-graphics-api-note`}
          onchange={(event) => setGraphicsApi(event.currentTarget.value as GraphicsApi | 'auto')}
        >
          <option value="auto">{t('ui', 'graphicsApiAuto')}</option>
          {#each graphicsApis.filter((api) => apis.includes(api)) as api (api)}
            <option value={api}>{apiLabels[api]}</option>
          {/each}
        </select>
      </label>
      <p
        class="battle-settings-note"
        id={`${prefix}-graphics-api-note`}
        role={apiNote === 'graphicsApiFallback' ? 'alert' : undefined}
      >
        {t('ui', apiNote)}
      </p>
      <details class="ui-details battle-details">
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
          {#if supported && waits(key)}
            <p class="battle-settings-note">{t('ui', 'graphicsNextMatch')}</p>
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
