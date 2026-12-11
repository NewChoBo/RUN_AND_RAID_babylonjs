<script lang="ts">
  import { flushSync, onMount } from 'svelte';
  import { t } from '#content/locales/locale.ts';
  import { installLanguagePicker } from '../../platform/browser/device/ui-language.ts';
  import { setUiTheme, uiTheme, uiThemes } from '../../platform/browser/device/ui-theme.ts';
  import {
    defaultBattleRenderer,
    setBattleRenderer,
    battleRenderer,
    battleRenderers,
    type BattleRenderer,
  } from '../../platform/browser/device/battle-settings.ts';
  import { webgpuSupported } from '../../platform/browser/rendering/webgpu-support.ts';
  import { playStats } from '../../platform/browser/stats/play-stats.ts';
  import { showPlayStatsConsent } from '../launch/play-stats-consent.ts';
  import UiButton from '../../ui/UiButton.svelte';
  import BattleSettings from './BattleSettings.svelte';
  import type { SettingsSession } from './settings.ts';

  const {
    dialog,
    closeButton,
    display,
    sessionActive,
  }: {
    dialog: HTMLDialogElement;
    closeButton: HTMLButtonElement;
    display: Document;
    sessionActive: () => boolean;
  } = $props();
  let language: HTMLSelectElement;
  let battleSettings: ReturnType<typeof BattleSettings>;
  let fullscreen = $state(false);
  const stats = playStats();
  let statsOn = $state(stats?.enabled() ?? false);
  let fullscreenEnabled = $state(false);
  let switching = $state(false);
  let languageDeferred = $state(false);
  let status = $state('');
  let renderer = $state(battleRenderer());
  let theme = $state(uiTheme());
  let rendererPending = $state(false);
  let rendererError = $state(false);
  let session = $state.raw<SettingsSession>();
  /** Lite draws only on WebGPU, so it is offered where the browser can start WebGPU. */
  let webgpu = $state(false);
  void webgpuSupported().then((supported) => (webgpu = supported));

  function updateDisplay() {
    fullscreen = Boolean(display.fullscreenElement);
    fullscreenEnabled = display.fullscreenEnabled;
    if (!fullscreen && !fullscreenEnabled) status = t('startup', 'fullscreenUnavailable');
  }

  async function toggleFullscreen() {
    switching = true;
    status = '';
    try {
      if (display.fullscreenElement) await display.exitFullscreen();
      else await display.documentElement.requestFullscreen();
    } catch {
      status = t('ui', 'fullscreenFailed');
    } finally {
      switching = false;
      updateDisplay();
    }
  }

  function rendererAllowed(value: BattleRenderer) {
    return (
      session?.battleRenderers?.includes(value) ??
      (value !== 'unity' || defaultBattleRenderer === 'unity')
    );
  }

  function currentRenderer() {
    return session?.currentBattleRenderer?.() ?? battleRenderer();
  }

  async function changeRenderer(next: string) {
    const selected = battleRenderers.find((value) => value === next);
    if (!selected || !rendererAllowed(selected) || rendererPending) return;
    const owner = session;
    renderer = selected;
    rendererError = false;
    rendererPending = true;
    try {
      await owner?.changeBattleRenderer?.(selected);
      setBattleRenderer(selected);
    } catch {
      renderer = currentRenderer();
      rendererError = session === owner;
    } finally {
      rendererPending = false;
    }
  }

  onMount(() => {
    const removeLanguagePicker = installLanguagePicker(language, sessionActive);
    const stopKeys = (event: KeyboardEvent) => event.stopPropagation();
    const cancel = (event: Event) => {
      event.preventDefault();
      dismiss();
    };
    const closeOnRoute = () => close();
    const observeDisplay = () => display.addEventListener('fullscreenchange', updateDisplay);
    const detachDisplay = () => display.removeEventListener('fullscreenchange', updateDisplay);
    dialog.addEventListener('keydown', stopKeys);
    dialog.addEventListener('cancel', cancel);
    window.addEventListener('hashchange', closeOnRoute);
    window.addEventListener('pageshow', observeDisplay);
    window.addEventListener('pagehide', detachDisplay);
    observeDisplay();
    return () => {
      removeLanguagePicker();
      dialog.removeEventListener('keydown', stopKeys);
      dialog.removeEventListener('cancel', cancel);
      window.removeEventListener('hashchange', closeOnRoute);
      window.removeEventListener('pageshow', observeDisplay);
      window.removeEventListener('pagehide', detachDisplay);
      detachDisplay();
    };
  });

  export function isOpen(owner: SettingsSession['dismiss']) {
    return dialog.open && session?.dismiss === owner;
  }

  export function update(next: SettingsSession) {
    if (isOpen(next.dismiss)) session = next;
  }

  export function close(owner?: SettingsSession['dismiss']) {
    if (owner && !isOpen(owner)) return;
    battleSettings.resetPreview();
    dialog.close();
    session = undefined;
  }

  export function dismiss() {
    if (session) session.dismiss();
    else close();
  }

  export function open(next?: SettingsSession) {
    battleSettings.resetPreview();
    flushSync(() => {
      session = next;
      if (!rendererPending) renderer = currentRenderer();
      rendererError = false;
      status = '';
      languageDeferred = sessionActive();
      theme = uiTheme();
      statsOn = stats?.enabled() ?? false;
      updateDisplay();
    });
    const label = next?.closeLabel ?? t('ui', 'close');
    closeButton.setAttribute('aria-label', label);
    closeButton.title = label;
    if (!dialog.open) dialog.showModal();
    closeButton.focus({ preventScroll: true });
  }
</script>

<BattleSettings
  prefix="settings"
  bodyClass="ui-dialog-body settings-body"
  bind:this={battleSettings}
  previewControls={session?.previewControls}
  {renderer}
>
  {#snippet beforePanels()}
    {#if session?.notice}
      <p class="settings-session-notice">{session.notice}</p>
    {/if}
    {#if session?.primaryAction}
      <UiButton variant="raised" onclick={session.primaryAction.run}>
        {session.primaryAction.label}
      </UiButton>
    {/if}
  {/snippet}
  {#snippet graphicsHeader()}
    <div id="settings-display" class="settings-row">
      <span>{t('ui', 'displayMode')}</span>
      <UiButton
        id="settings-fullscreen"
        disabled={switching || (!fullscreen && !fullscreenEnabled)}
        onclick={toggleFullscreen}
      >
        {t('ui', fullscreen ? 'exitFullscreen' : 'enterFullscreen')}
      </UiButton>
    </div>
    <p id="settings-status" role="status">{status}</p>
    <div class="settings-row">
      <label for="settings-renderer">{t('ui', 'graphicsRenderer')}</label>
      <select
        class="ui-field"
        id="settings-renderer"
        value={renderer}
        disabled={rendererPending}
        aria-describedby="settings-renderer-note"
        onchange={(event) => void changeRenderer(event.currentTarget.value)}
      >
        <option value="babylon" disabled={!rendererAllowed('babylon')}>Babylon.js</option>
        {#if webgpu || renderer === 'babylon-lite'}
          <option value="babylon-lite" disabled={!webgpu || !rendererAllowed('babylon-lite')}>
            Babylon Lite (WebGPU)
          </option>
        {/if}
        <option value="unity" disabled={!rendererAllowed('unity')}>Unity</option>
        <option value="unreal" disabled>Unreal Engine</option>
      </select>
    </div>
    <p id="settings-renderer-note" role="status">
      {t(
        'ui',
        rendererPending
          ? 'graphicsRendererSwitching'
          : rendererError
            ? 'graphicsRendererFailed'
            : session?.changeBattleRenderer
              ? 'graphicsRendererLiveNote'
              : 'graphicsRendererNote',
      )}
    </p>
  {/snippet}
  {#snippet afterPanels()}
    <p id="settings-language-note" hidden={!languageDeferred}>{t('ui', 'languageAfterRoom')}</p>
  {/snippet}
</BattleSettings>

<footer class="settings-footer">
  <div class="settings-pickers">
    <div class="settings-row">
      <label for="settings-language">{t('ui', 'language')}</label>
      <select
        class="ui-field"
        id="settings-language"
        bind:this={language}
        aria-describedby={languageDeferred ? 'settings-language-note' : undefined}
      >
        <option value="ko" lang="ko">한국어</option>
        <option value="en" lang="en">English</option>
      </select>
    </div>
    <div class="settings-row">
      <label for="settings-theme">{t('ui', 'uiTheme')}</label>
      <select
        class="ui-field"
        id="settings-theme"
        value={theme}
        onchange={(event) => (theme = setUiTheme(event.currentTarget.value))}
      >
        {#each uiThemes as value (value)}
          <option {value}>
            {t('ui', value === 'modern' ? 'uiThemeModern' : 'uiThemeClassic')}
          </option>
        {/each}
      </select>
    </div>
  </div>
  {#if stats}
    <div class="settings-play-stats">
      <label class="settings-row" title={t('ui', 'playStatsNote')}>
        <span>{t('ui', 'playStats')}</span>
        <input
          type="checkbox"
          id="settings-play-stats"
          checked={statsOn}
          disabled={stats.blockedByBrowser()}
          onchange={(event) => {
            stats.setEnabled(event.currentTarget.checked);
            statsOn = stats.enabled();
          }}
        />
      </label>
      <UiButton
        variant="compact"
        onclick={() => void showPlayStatsConsent(stats).then(() => (statsOn = stats.enabled()))}
      >
        {t('ui', 'playStatsShowItems')}
      </UiButton>
    </div>
  {/if}
  <a
    class="settings-credits-link"
    href="./assets/licenses/project.html"
    target="_blank"
    rel="noopener"
  >
    {t('ui', 'copyrightAndLicenses')}
  </a>
</footer>

{#if session}
  <footer class="ui-dialog-actions settings-session-actions">
    {#each session.actions as action (action.label)}
      <UiButton onclick={action.run} disabled={!action.run}>
        {action.label}
        {#if action.detail}<small>{action.detail}</small>{/if}
      </UiButton>
    {/each}
  </footer>
{/if}
