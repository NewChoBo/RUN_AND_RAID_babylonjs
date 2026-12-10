<script lang="ts">
  import { flushSync } from 'svelte';
  import { t } from '#content/locales/locale.ts';
  import type { RaidEntry } from '../../../platform/photon/raid/raid-room.ts';
  import UiButton from '../../../ui/UiButton.svelte';
  import UiPager from '../../../ui/UiPager.svelte';
  import { pageOf } from '../../../ui/pager.ts';

  interface Actions {
    connect(code: string, entry: RaidEntry): void;
    tutorial(): void;
    training(): void;
    practice(): void;
  }

  const titles = {
    entry: 'chooseMode',
    private: 'customGame',
    code: 'enterCode',
    lab: 'lab',
    story: 'storyMode',
  } as const;
  const labPageSize = 6;
  const experiments = [
    ['experimentSiege', null],
    ['experimentControl', null],
    ['experimentSurvival', null],
    ['experimentOpenField', '/survival'],
    ['thirdPersonCombat', '/third-person'],
    ['teamDeathmatch', '/deathmatch'],
    ['mapEditor', '/map-editor'],
    ['experimentZombie', null],
    ['experimentOperations', null],
    ['experimentIsometricRpg', null],
  ] as const;
  const modes = ['normalGame', 'rankedGame'] as const;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  type Page = keyof typeof titles;
  const initialFocus: Partial<Record<Page, string>> = {
    entry: '#match-custom',
    private: '#match-host',
    code: '#match-code',
  };
  const returnFocus: Partial<Record<Page, string>> = {
    lab: '#match-lab',
    story: '#match-story',
  };

  const { dialog, heading }: { dialog: HTMLDialogElement; heading: HTMLHeadingElement } = $props();
  let actions: Actions | undefined;
  let page = $state<Page>('entry');
  let labPage = $state(0);
  const shownExperiments = $derived(pageOf(experiments, labPage, labPageSize));
  let room = $state(false);
  let startupError = $state(false);
  let message = $state('');
  let code = $state('');

  function focus(selector?: string) {
    const target = selector && dialog.querySelector<HTMLElement>(selector);
    (target || heading).focus({ preventScroll: true });
  }

  function select(next: Page, returnTo?: string) {
    flushSync(() => (page = next));
    heading.textContent = t('ui', titles[page]);
    focus(returnTo ?? initialFocus[page]);
  }

  function back() {
    select(page === 'code' ? 'private' : 'entry', returnFocus[page]);
  }

  function host() {
    const roomCode = Array.from(
      crypto.getRandomValues(new Uint8Array(6)),
      (value) => alphabet[value % alphabet.length],
    ).join('');
    actions?.connect(roomCode, 'host');
  }

  function normalizeCode(value: string) {
    code = value
      .toUpperCase()
      .replace(/[^A-Z2-9]/g, '')
      .slice(0, 6);
  }

  function join() {
    if (code.length === 6) actions?.connect(code, 'join');
  }

  export function configure(value: Actions) {
    actions = value;
  }

  export function show(inRoom: boolean, hidden: boolean, resetPage = false) {
    flushSync(() => {
      room = inRoom;
      startupError = false;
      message = '';
      if (resetPage) {
        page = 'entry';
        labPage = 0;
      }
    });
    heading.textContent = room ? t('raid', 'connecting') : t('ui', titles[page]);
    if (hidden) {
      dialog.close();
      return;
    }
    if (!dialog.open) dialog.showModal();
    focus(room ? undefined : initialFocus[page]);
  }

  export function setMessage(value: string) {
    message = value;
  }

  export function showStartupError() {
    flushSync(() => (startupError = true));
    if (!dialog.open) dialog.showModal();
    focus('#startup-error button');
  }
</script>

<div class="ui-dialog-body">
  {#if startupError}
    <div id="startup-error">
      <p role="alert">{t('ui', 'arenaError')}</p>
      <UiButton onclick={() => location.reload()}>{t('ui', 'reload')}</UiButton>
    </div>
  {/if}
  <output aria-live="polite">{message}</output>
  {#if !room && !startupError}
    <div class="match-options">
      {#if page === 'entry'}
        <div class="match-modes">
          {#each modes as mode (mode)}
            <UiButton
              variant="menu"
              disabled={mode === 'rankedGame'}
              onclick={() => actions?.connect('', 'quick')}
            >
              {t('ui', mode)}
            </UiButton>
            <UiButton
              variant="menu"
              disabled
              aria-label={t('ui', 'playModeTogether', { mode: t('ui', mode) })}
            >
              {t('ui', 'playTogether')}
            </UiButton>
          {/each}
          <UiButton id="match-custom" variant="menu" onclick={() => select('private')}>
            {t('ui', 'customGame')}
          </UiButton>
          <UiButton variant="menu" onclick={() => actions?.tutorial()}>
            {t('ui', 'tutorial')}
          </UiButton>
          <UiButton variant="menu-practice" onclick={() => actions?.training()}>
            {t('ui', 'trainingGround')}
          </UiButton>
          <UiButton variant="menu-practice" onclick={() => actions?.practice()}>
            {t('ui', 'offlinePractice')}
          </UiButton>
          <UiButton id="match-lab" variant="menu-practice" onclick={() => select('lab')}>
            {t('ui', 'lab')}
          </UiButton>
          <UiButton id="match-story" variant="menu-practice" onclick={() => select('story')}>
            {t('ui', 'storyMode')}
          </UiButton>
        </div>
      {:else if page === 'private'}
        <UiButton id="match-host" onclick={host}>{t('raid', 'hostRoom')}</UiButton>
        <UiButton onclick={() => select('code')}>{t('ui', 'joinByCode')}</UiButton>
      {:else if page === 'code'}
        <input
          id="match-code"
          class="ui-field"
          placeholder={t('raid', 'roomCode')}
          aria-label={t('raid', 'roomCode')}
          maxlength={6}
          autocomplete="off"
          spellcheck={false}
          bind:value={() => code, normalizeCode}
          onkeydown={(event) => {
            if (event.key === 'Enter') join();
          }}
        />
        <UiButton onclick={join} disabled={code.length !== 6}>{t('raid', 'joinRoom')}</UiButton>
      {:else if page === 'story'}
        <ol class="match-story" role="list" aria-labelledby={heading.id}>
          {#each [1, 2, 3] as level (level)}
            <li aria-current={level === 1 ? 'step' : undefined}>
              <strong class="ui-surface ui-surface--recessed">
                {t('ui', 'storyLevel', { level })}
              </strong>
              <small>{t('ui', level === 1 ? 'storyLevelPending' : 'storyLevelLocked')}</small>
            </li>
          {/each}
        </ol>
      {:else}
        <ul class="match-modes match-lab" aria-labelledby={heading.id}>
          {#each shownExperiments.items as [mode, path] (mode)}
            <li>
              <UiButton
                variant="menu"
                disabled={!path}
                onclick={path ? () => (location.hash = path) : undefined}
              >
                {t('ui', mode)}
              </UiButton>
            </li>
          {/each}
        </ul>
        <UiPager
          class="match-pager"
          page={shownExperiments.page}
          count={shownExperiments.count}
          labels={{
            group: t('ui', 'labPages'),
            previous: t('ui', 'previousPage'),
            next: t('ui', 'nextPage'),
            status: (current, count) => t('ui', 'pageStatus', { page: current, count }),
          }}
          onchange={(next) => (labPage = next)}
        />
      {/if}
      {#if page !== 'entry'}
        <UiButton class="match-back" onclick={back}>{t('ui', 'back')}</UiButton>
      {/if}
    </div>
  {/if}
</div>
