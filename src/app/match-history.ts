import { getLocale } from '../content/locales/locale.ts';
import { raidText } from '../content/locales/run-and-raid.ts';
import { uiText } from '../content/locales/ui.ts';
import { RAID_HZ } from '../game/raid/raid-rules.ts';
import {
  listRaidRecords,
  RAID_HISTORY_LIMIT,
  type RaidRecordSummary,
} from '../platform/browser/raid-history.ts';
import { button, element } from '../ui/elements.ts';
import { uiIcon } from '../ui/icons.ts';
import { addPickFace } from '../ui/raid-pick-face.ts';
import { createRaidMatchTable } from '../ui/raid-match-table.ts';
import { matchClock } from '../ui/raid-scoreboard.ts';

const panel = document.querySelector<HTMLElement>('#match-history')!;
const status = panel.querySelector<HTMLElement>('[role="status"]')!;
const table = panel.querySelector<HTMLTableElement>('.history-list')!;
const details = panel.querySelector<HTMLDialogElement>('#history-details')!;
const detailHeading = details.querySelector('h2')!;
const detailTable = createRaidMatchTable(details.querySelector('.history-detail-table')!);
let latest = 0;

window.addEventListener('hashchange', () => {
  if (details.open) details.close();
});

panel.querySelector('[data-history-retention]')!.textContent = uiText('historyRetention', {
  count: RAID_HISTORY_LIMIT,
});
for (const heading of [
  uiText('historyOutcome'),
  raidText('runner'),
  uiText('historyDate'),
  raidText('resultTime'),
  raidText('kda'),
  uiText('historyReplay'),
])
  element('th', table.tHead!.rows[0]!, heading).scope = 'col';

function addRecord(
  record: RaidRecordSummary,
  date: Intl.DateTimeFormat,
  clock: Intl.DateTimeFormat,
) {
  const runner = record.runners[record.slot]!;
  const name = raidText(runner.hero);
  const winner = record.result.winner;
  const outcome =
    winner === 'draw' ? 'draw' : winner === (record.slot < 2 ? 0 : 1) ? 'win' : 'lose';
  const mode = raidText(record.mode === 'practice' ? 'solo' : 'online');
  const playedAt = date.format(record.endedAt) + ' ' + clock.format(record.endedAt);
  const duration = matchClock(Math.floor(record.ticks / RAID_HZ));
  function showDetails() {
    detailHeading.textContent = name + ' · ' + raidText(outcome);
    details.querySelector('header p')!.textContent = [
      playedAt,
      mode,
      duration,
      raidText(record.result.reason === 'time' ? 'timeUp' : 'destruction'),
    ].join(' · ');
    detailTable(
      record.runners.map((member, slot) => ({ ...member, slot, team: slot < 2 ? 0 : 1 })),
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
  element('strong', row.insertCell(), raidText(outcome));
  const participant = element('th', row);
  participant.scope = 'row';
  const profile = button(participant, '', showDetails);
  profile.className = 'history-runner';
  profile.setAttribute('aria-label', uiText('historyDetail', { hero: name, date: playedAt }));
  profile.setAttribute('aria-haspopup', 'dialog');
  const face = element('span', profile);
  face.className = 'history-face';
  addPickFace(face, runner.hero);
  const identity = element('span', profile);
  element('strong', identity, name);
  element('small', identity, mode);
  profile.append(uiIcon('next'));
  const time = element('time', row.insertCell());
  time.dateTime = new Date(record.endedAt).toISOString();
  element('span', time, date.format(record.endedAt));
  element('small', time, clock.format(record.endedAt));
  row.insertCell().textContent = duration;
  row.insertCell().textContent = [runner.kills, runner.deaths, runner.assists].join(' / ');
  const playback = row.insertCell();
  if (record.replayAvailable) {
    const link = element('a', playback);
    link.className = 'history-watch';
    link.href = '#/replay/' + encodeURIComponent(record.id);
    link.setAttribute(
      'aria-label',
      uiText('historyWatchMatch', {
        hero: name,
        date: playedAt,
      }),
    );
    link.append(uiIcon('next'), uiText('historyWatch'));
  } else {
    element('small', playback, uiText('historyUnavailable'));
  }
}

export async function showMatchHistory() {
  const request = ++latest;
  table.hidden = true;
  table.tBodies[0]!.replaceChildren();
  status.hidden = false;
  status.textContent = uiText('historyLoading');
  try {
    const records = await listRaidRecords();
    if (request !== latest || panel.hidden) return;
    if (!records.length) {
      status.textContent = uiText('historyEmpty');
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
    status.textContent = uiText('historyLoadError');
    button(status, uiText('historyRetry'), () => void showMatchHistory());
  }
}
