<script lang="ts">
  import { flushSync, onMount } from 'svelte';
  import { t } from '#content/locales/locale.ts';
  import { installLanguagePicker } from '../../platform/browser/device/ui-language.ts';
  import UiButton from '../../ui/UiButton.svelte';
  import { createBattleSettings } from './battle-settings.ts';

  const {
    dialog,
    display,
    sessionActive,
  }: {
    dialog: HTMLDialogElement;
    display: Document;
    sessionActive: () => boolean;
  } = $props();
  let body: HTMLDivElement;
  let language: HTMLSelectElement;
  let displayRow: HTMLDivElement;
  let statusLine: HTMLParagraphElement;
  let languageNote: HTMLParagraphElement;
  let battleSettings: ReturnType<typeof createBattleSettings>;
  let fullscreen = $state(false);
  let fullscreenEnabled = $state(false);
  let switching = $state(false);
  let languageDeferred = $state(false);
  let status = $state('');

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
    battleSettings = createBattleSettings(body, 'settings');
    battleSettings.graphics.prepend(displayRow, statusLine);
    body.append(languageNote);
    const removeLanguagePicker = installLanguagePicker(language, sessionActive);
    const stopKeys = (event: KeyboardEvent) => event.stopPropagation();
    const close = () => dialog.close();
    const observeDisplay = () => display.addEventListener('fullscreenchange', updateDisplay);
    const detachDisplay = () => display.removeEventListener('fullscreenchange', updateDisplay);
    dialog.addEventListener('keydown', stopKeys);
    window.addEventListener('hashchange', close);
    window.addEventListener('pageshow', observeDisplay);
    window.addEventListener('pagehide', detachDisplay);
    observeDisplay();
    return () => {
      removeLanguagePicker();
      dialog.removeEventListener('keydown', stopKeys);
      window.removeEventListener('hashchange', close);
      window.removeEventListener('pageshow', observeDisplay);
      window.removeEventListener('pagehide', detachDisplay);
      detachDisplay();
    };
  });

  export function open() {
    battleSettings.refresh();
    flushSync(() => {
      status = '';
      languageDeferred = sessionActive();
      updateDisplay();
    });
    if (!dialog.open) dialog.showModal();
    return dialog;
  }
</script>

<div class="ui-dialog-body settings-body" bind:this={body}>
  <p id="settings-language-note" bind:this={languageNote} hidden={!languageDeferred}>
    {t('ui', 'languageAfterRoom')}
  </p>
</div>

<div id="settings-display" class="settings-row" bind:this={displayRow}>
  <span>{t('ui', 'displayMode')}</span>
  <UiButton
    id="settings-fullscreen"
    disabled={switching || (!fullscreen && !fullscreenEnabled)}
    onclick={toggleFullscreen}
  >
    {t('ui', fullscreen ? 'exitFullscreen' : 'enterFullscreen')}
  </UiButton>
</div>
<p id="settings-status" role="status" bind:this={statusLine}>{status}</p>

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
