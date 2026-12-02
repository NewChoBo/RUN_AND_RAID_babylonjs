import { getLocale, translate } from '#content/locales/locale.ts';
import type { TranslationKey } from '#content/locales/resources.ts';
import { raidTeamOfSlot } from '#content/raid/session/match-format.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import { RAID_REPLAY_VERSION } from '#game/raid/raid-version.ts';
import type { RaidReplaySource } from '#game/raid/replay/raid-replay.ts';
import {
  decodeRaidReplayFile,
  encodeRaidReplayFile,
  RAID_REPLAY_FILE_BYTES,
} from './replay-file.ts';
import {
  listRaidRecords,
  loadRaidReplay,
  RAID_HISTORY_LIMIT,
  type RaidRecordSummary,
} from '../../../platform/browser/storage/raid-history.ts';
import { button, element, uiButton } from '../../../ui/elements.ts';
import { setButtonIcon, uiIcon } from '../../../ui/icons.ts';
import { addPickFace } from '../characters/presentation/raid-pick-face.ts';
import { createRaidMatchTable } from '../results/raid-match-table.ts';
import { matchClock } from '../battle/raid-scoreboard.ts';

const panel = document.querySelector<HTMLElement>('#match-history')!;
const status = panel.querySelector<HTMLElement>('.history-status')!;
const fileStatus = panel.querySelector<HTMLElement>('.history-file-status')!;
const fileInput = panel.querySelector<HTMLInputElement>('[data-replay-file]')!;
const openFile = panel.querySelector<HTMLButtonElement>('[data-replay-open]')!;
const table = panel.querySelector<HTMLTableElement>('.history-list')!;
const details = panel.querySelector<HTMLDialogElement>('#history-details')!;
const detailHeading = details.querySelector('h2')!;
const detailTable = createRaidMatchTable(details.querySelector('.history-detail-table')!);
let latest = 0;

openFile.onclick = () => fileInput.click();

window.addEventListener('hashchange', () => {
  if (details.open) details.close();
});

panel.querySelector('[data-history-retention]')!.textContent = translate('ui', 'historyRetention', {
  count: RAID_HISTORY_LIMIT,
});
const columns: readonly [heading: string, className?: string, compactHeading?: string][] = [
  [translate('ui', 'historyOutcome')],
  [translate('raid', 'runner')],
  [translate('ui', 'historyDate')],
  [translate('raid', 'resultTime'), undefined, translate('ui', 'historyDurationShort')],
  [translate('raid', 'kda'), 'history-kda', 'K / D / A'],
  [translate('ui', 'historyMatchVersion'), 'history-version'],
  [translate('ui', 'historyReplay'), 'history-replay'],
];
for (const [heading, className, compactHeading] of columns) {
  const column = element('th', table.tHead!.rows[0]!, heading);
  column.scope = 'col';
  if (className) column.className = className;
  column.title = heading;
  if (compactHeading) {
    column.textContent = '';
    column.setAttribute('aria-label', heading);
    element('span', column, heading).className = 'history-full-heading';
    element('span', column, compactHeading).className = 'history-short-heading';
  }
}

function showFileStatus(message?: TranslationKey<'ui'>) {
  fileStatus.hidden = message === undefined;
  fileStatus.textContent = message ? translate('ui', message) : '';
}

async function downloadReplay(record: RaidRecordSummary, control: HTMLButtonElement) {
  const request = latest;
  control.disabled = true;
  showFileStatus();
  try {
    const replay = await loadRaidReplay(record.id);
    if (!replay) throw new Error('Missing replay');
    const blob = new Blob([encodeRaidReplayFile(replay)], { type: 'application/json' });
    if (blob.size > RAID_REPLAY_FILE_BYTES) {
      if (request === latest && !panel.hidden) showFileStatus('historyFileTooLarge');
      return;
    }
    const url = URL.createObjectURL(blob);
    const time = new Date(record.endedAt).toISOString().replaceAll(':', '-');
    const anchor = element('a', document.body);
    anchor.hidden = true;
    anchor.href = url;
    anchor.download = `run-and-raid-${time}.raid-replay.json`;
    try {
      anchor.click();
    } finally {
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    }
  } catch {
    if (request === latest && !panel.hidden) showFileStatus('historyDownloadError');
  } finally {
    control.disabled = false;
  }
}

function addRecord(
  record: RaidRecordSummary,
  date: Intl.DateTimeFormat,
  clock: Intl.DateTimeFormat,
) {
  const runner = record.runners[record.slot]!;
  const name = translate('raid', runner.hero);
  const winner = record.result.winner;
  const outcome =
    winner === 'draw' ? 'draw' : winner === (record.slot < 2 ? 0 : 1) ? 'win' : 'lose';
  const mode = translate('raid', record.mode === 'practice' ? 'solo' : 'online');
  const playedAt = date.format(record.endedAt) + ' ' + clock.format(record.endedAt);
  const duration = matchClock(Math.floor(record.ticks / RAID_HZ));
  const version = record.replayVersion;
  const versionLabel =
    version === null
      ? ''
      : translate(
          'ui',
          version === RAID_REPLAY_VERSION
            ? 'historyReplayCurrent'
            : version < RAID_REPLAY_VERSION
              ? 'historyReplayOlder'
              : 'historyReplayNewer',
          { version },
        );
  function showDetails() {
    detailHeading.textContent = name + ' · ' + translate('raid', outcome);
    details.querySelector('header p')!.textContent = [
      playedAt,
      mode,
      duration,
      translate('raid', record.result.reason === 'time' ? 'timeUp' : 'destruction'),
      versionLabel,
    ]
      .filter(Boolean)
      .join(' · ');
    detailTable(
      record.runners.map((member, slot) => ({ ...member, slot, team: raidTeamOfSlot(slot) })),
      record.damage,
      record.slot,
    );
    details.showModal();
    detailHeading.focus({ preventScroll: true });
  }
  const row = table.tBodies[0]!.insertRow();
  row.dataset.outcome = outcome;
  row.onclick = (event) => {
    if (event.target instanceof Element && !event.target.closest('a, button')) showDetails();
  };
  element('strong', row.insertCell(), translate('raid', outcome));
  const participant = element('th', row);
  participant.scope = 'row';
  const profile = button(participant, '', showDetails);
  profile.className = 'history-runner';
  profile.setAttribute(
    'aria-label',
    translate('ui', 'historyDetail', { hero: name, date: playedAt }),
  );
  profile.setAttribute('aria-haspopup', 'dialog');
  const face = element('span', profile);
  face.className = 'history-face';
  addPickFace(face, runner.hero);
  const identity = element('span', profile);
  identity.className = 'history-runner-name';
  element('strong', identity, name);
  element('small', identity, mode);
  profile.append(uiIcon('next'));
  const time = element('time', row.insertCell());
  time.dateTime = new Date(record.endedAt).toISOString();
  time.title = playedAt;
  element('span', time, date.format(record.endedAt));
  element('small', time, clock.format(record.endedAt));
  row.insertCell().textContent = duration;
  const stats = [runner.kills, runner.deaths, runner.assists];
  const score = row.insertCell();
  score.className = 'history-kda';
  score.title = stats.join(' / ');
  element('span', score, score.title).className = 'history-kda-spaced';
  element('span', score, stats.join('/')).className = 'history-kda-compact';
  const versionCell = row.insertCell();
  versionCell.className = 'history-version';
  if (versionLabel) versionCell.title = versionLabel;
  element('small', versionCell, versionLabel || '—');
  const playback = row.insertCell();
  playback.className = 'history-replay';
  if (record.replayAvailable) {
    const actions = element('div', playback);
    actions.className = 'ui-actions history-actions';
    const link = element('a', actions);
    link.className = 'ui-button ui-button--compact ui-icon-button';
    link.href = '#/replay/' + encodeURIComponent(record.id);
    link.setAttribute(
      'aria-label',
      translate('ui', 'historyWatchMatch', {
        hero: name,
        date: playedAt,
      }),
    );
    link.title = translate('ui', 'historyWatch');
    link.append(uiIcon('next'));
    const download = uiButton('', { variant: 'compact' });
    setButtonIcon(
      download,
      'download',
      translate('ui', 'historyDownloadMatch', { hero: name, date: playedAt }),
    );
    download.title = translate('ui', 'historyDownload');
    download.onclick = () => void downloadReplay(record, download);
    actions.append(download);
  } else {
    element('small', playback, translate('ui', 'historyUnavailable'));
  }
}

export async function showMatchHistory(playFile: (source: RaidReplaySource) => void) {
  const request = ++latest;
  showFileStatus();
  openFile.disabled = false;
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    if (file.size > RAID_REPLAY_FILE_BYTES) {
      showFileStatus('historyFileTooLarge');
      return;
    }
    openFile.disabled = true;
    showFileStatus('historyFileReading');
    try {
      const text = await file.text();
      if (request !== latest || panel.hidden) return;
      const loaded = decodeRaidReplayFile(text);
      if ('error' in loaded) {
        showFileStatus(loaded.error === 'version' ? 'historyFileVersion' : 'historyFileInvalid');
        return;
      }
      showFileStatus();
      playFile(loaded.replay);
    } catch {
      if (request === latest && !panel.hidden) showFileStatus('historyFileReadError');
    } finally {
      if (request === latest) openFile.disabled = false;
    }
  };
  table.hidden = true;
  table.tBodies[0]!.replaceChildren();
  status.hidden = false;
  status.textContent = translate('ui', 'historyLoading');
  try {
    const records = await listRaidRecords();
    if (request !== latest || panel.hidden) return;
    if (!records.length) {
      status.textContent = translate('ui', 'historyEmpty');
      return;
    }
    const date = new Intl.DateTimeFormat(getLocale(), {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const clock = new Intl.DateTimeFormat(getLocale(), {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    for (const record of records) addRecord(record, date, clock);
    status.hidden = true;
    table.hidden = false;
    panel.querySelector('.history-scroll')!.scrollTop = 0;
  } catch {
    if (request !== latest || panel.hidden) return;
    status.textContent = translate('ui', 'historyLoadError');
    status.append(
      uiButton(translate('ui', 'historyRetry'), {
        variant: 'raised',
        action: () => void showMatchHistory(playFile),
      }),
    );
  }
}
