<script lang="ts">
  import { flushSync, onMount } from 'svelte';
  import { t } from '#content/locales/locale.ts';
  import { installLanguagePicker } from '../../platform/browser/device/ui-language.ts';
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
  let fullscreenEnabled = $state(false);
  let switching = $state(false);
  let languageDeferred = $state(false);
  let status = $state('');
  let session = $state.raw<SettingsSession>();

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
      status = '';
      languageDeferred = sessionActive();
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
  {/snippet}
  {#snippet afterPanels()}
    <p id="settings-language-note" hidden={!languageDeferred}>{t('ui', 'languageAfterRoom')}</p>
  {/snippet}
</BattleSettings>

<footer class="settings-footer">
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
