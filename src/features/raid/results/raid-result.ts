import { translate } from '#content/locales/locale.ts';
import { battleOutfit } from '#content/characters/catalogs/battle-outfits.ts';
import { RAID_HZ, type RaidView } from '#game/raid/raid-match.ts';
import { button, element } from '../../../ui/elements.ts';
import { createRaidMatchTable } from './raid-match-table.ts';
import { setRunnerArt } from '../characters/presentation/raid-runner-art.ts';
import { matchClock } from '../battle/raid-scoreboard.ts';
import './raid-result.css';

export function createRaidResult(actions: { retry(): void; leave(): void }) {
  const ending = element('dialog', document.body);
  ending.className = 'raid-ending';
  ending.dataset.screen = 'ending';
  let skipEnding: (() => void) | undefined;
  function skip() {
    const action = skipEnding;
    skipEnding = undefined;
    action?.();
  }
  const skipButton = button(ending, '', skip);
  skipButton.className = 'raid-ending-skip';
  skipButton.setAttribute('aria-keyshortcuts', 'Enter Space Escape');
  const banner = element('span', skipButton);
  banner.className = 'raid-result-banner';
  banner.lang = 'en';
  banner.setAttribute('aria-hidden', 'true');
  ending.oncancel = (event) => {
    event.preventDefault();
    skip();
  };
  ending.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Tab' && !skipButton.hasAttribute('data-keyboard-focus')) {
      event.preventDefault();
      skipButton.dataset.keyboardFocus = '';
    }
  });
  const dialog = element('dialog', document.body);
  dialog.className = 'raid-result';
  dialog.dataset.screen = 'result';
  const sheet = element('section', dialog);
  const header = element('header', sheet);
  const art = element('img', header);
  art.alt = '';
  const reason = element('strong', header);
  const title = element('h2', header);
  title.tabIndex = -1;
  const clock = element('div', header);
  element('small', clock, translate('raid', 'resultTime'));
  const elapsed = element('time', clock);

  const scroll = element('div', sheet);
  scroll.className = 'raid-result-records';
  const renderTable = createRaidMatchTable(scroll);

  const footer = element('footer', sheet);
  const leads = element('span', footer);
  const saved = element('small', leads);
  saved.setAttribute('role', 'status');
  const leadCount = element('span', leads);
  const watch = element('a', footer, translate('raid', 'watchReplay'));
  watch.hidden = true;
  const retry = button(footer, translate('raid', 'retry'), actions.retry);
  button(footer, translate('raid', 'backToLobby'), actions.leave).className = 'raid-result-lobby';

  dialog.oncancel = (event) => event.preventDefault();
  dialog.addEventListener('keydown', (event) => event.stopPropagation());

  function show(
    view: RaidView,
    result: NonNullable<RaidView['result']>,
    slot: number,
    online: boolean,
    outfits: readonly (string | undefined)[],
    onSkip?: () => void,
  ) {
    const player = view.runners[slot]!;
    const outcome =
      result.winner === 'draw' ? 'draw' : result.winner === player.team ? 'win' : 'lose';
    const verdict = translate('raid', outcome);
    const recordsLabel = verdict + ' · ' + translate('raid', 'resultRecords');
    if (onSkip) {
      if (dialog.open) dialog.close();
      skipEnding = onSkip;
      ending.dataset.outcome = outcome;
      ending.setAttribute('aria-label', verdict);
      skipButton.setAttribute('aria-label', translate('raid', 'showResultRecords'));
      delete skipButton.dataset.keyboardFocus;
      banner.textContent = { win: 'VICTORY', lose: 'DEFEAT', draw: 'DRAW' }[outcome];
      banner.hidden = false;
      if (!ending.open) ending.showModal();
      skipButton.focus({ preventScroll: true });
      return;
    }
    closeEnding();
    dialog.dataset.outcome = outcome;
    dialog.setAttribute('aria-label', recordsLabel);
    title.textContent = verdict;
    reason.textContent = translate('raid', result.reason === 'time' ? 'timeUp' : 'destruction');
    elapsed.textContent = matchClock(Math.floor(view.tick / RAID_HZ));
    setRunnerArt(art, player.hero, false, battleOutfit(player.hero, outfits[slot]));
    leadCount.textContent = translate('raid', 'resultLeadChanges', { count: view.leadChanges });
    retry.hidden = online;

    renderTable(view.runners, view.damage, slot);

    if (!dialog.open) dialog.showModal();
    title.focus({ preventScroll: true });
  }
  function closeEnding() {
    skipEnding = undefined;
    if (ending.open) ending.close();
  }
  function hide() {
    closeEnding();
    if (dialog.open) dialog.close();
  }
  return {
    show,
    hide,
    setRecord(record?: { id: string; replayAvailable: boolean } | null) {
      saved.textContent = record === null ? translate('raid', 'recordNotSaved') : '';
      watch.hidden = !record;
      if (record) {
        watch.href = record.replayAvailable
          ? '#/replay/' + encodeURIComponent(record.id)
          : '#/history';
        watch.textContent = translate(
          'raid',
          record.replayAvailable ? 'watchReplay' : 'replayHistory',
        );
      }
    },
    hideEndingBanner() {
      banner.hidden = true;
    },
  };
}
