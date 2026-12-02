import { translate } from '#content/locales/locale.ts';
import type { MatchLoadingRoster } from './match-loading-roster.ts';
import { matchPortraitPosition } from '../characters/presentation/match-portrait.ts';
import { setRunnerArt } from '../characters/presentation/raid-runner-art.ts';

const arenaLoading = document.querySelector<HTMLDialogElement>('#arena-loading')!;
const title = arenaLoading.querySelector<HTMLElement>('#loading-title')!;
const lineup = arenaLoading.querySelector<HTMLElement>('.match-lineup')!;
const teams = Array.from(lineup.querySelectorAll<HTMLElement>('.match-team'));
const status = arenaLoading.querySelector<HTMLElement>('.loading-status')!;
const tip = arenaLoading.querySelector<HTMLElement>('#loading-tip')!;
const cancel = arenaLoading.querySelector<HTMLButtonElement>('.loading-cancel')!;
const tips = ['tipMarkTarget', 'tipWalk', 'tipQuickMatch', 'tipPractice'] as const;
let index = Math.floor(Math.random() * (tips.length + 1));
let timer: number | undefined;

function nextTip() {
  const key = tips[index];
  tip.textContent = key ? translate('ui', key) : translate('loading', 'tipAdvance');
  index = (index + 1) % (tips.length + 1);
}

export function closeLoadingScreen() {
  window.clearInterval(timer);
  arenaLoading.close();
  cancel.onclick = null;
  arenaLoading.oncancel = null;
  for (const team of teams) team.replaceChildren();
}

export function showArenaLoading(cancelEntry: () => void, roster?: MatchLoadingRoster) {
  title.textContent = translate('ui', 'wagonChase');
  arenaLoading.toggleAttribute('data-matchup', !!roster);
  lineup.hidden = !roster;
  for (const [i, team] of teams.entries()) {
    team.replaceChildren();
    team.setAttribute('aria-label', translate('ui', i === 0 ? 'blueTeam' : 'redTeam'));
  }
  let count = 0;
  function updateStatus() {
    status.textContent = roster
      ? translate('loading', 'lineupProgress', { count, total: roster.length })
      : translate('ui', 'arenaLoading');
  }
  const cards = roster?.map((seat) => {
    const card = document.createElement('article');
    card.className = 'match-card';
    card.dataset.slot = String(seat.slot);
    card.dataset.state = 'loading';
    const image = document.createElement('img');
    image.alt = '';
    image.style.setProperty('--portrait-x', matchPortraitPosition(seat.hero, seat.outfit?.skin));
    setRunnerArt(image, seat.hero, false, seat.outfit);
    const champion = document.createElement('strong');
    champion.className = 'match-champion';
    champion.textContent = seat.champion;
    const player = document.createElement('span');
    player.className = 'match-player';
    player.textContent = seat.player;
    const progress = document.createElement('span');
    progress.className = 'match-status';
    progress.textContent = translate('loading', 'modelLoading');
    card.append(image, champion, player, progress);
    teams[seat.slot < 2 ? 0 : 1]!.append(card);
    return { card, progress };
  });
  updateStatus();
  arenaLoading.querySelector<HTMLElement>('.loading-tip strong')!.textContent = translate(
    'loading',
    'tip',
  );
  cancel.textContent = translate('ui', 'cancelEntry');
  cancel.onclick = cancelEntry;
  arenaLoading.oncancel = (event) => {
    event.preventDefault();
    cancelEntry();
  };
  nextTip();
  window.clearInterval(timer);
  timer = window.setInterval(nextTip, 8000);
  if (!arenaLoading.open) arenaLoading.showModal();
  title.focus({ preventScroll: true });
  return (slot: number, available: boolean) => {
    const entry = cards?.[slot];
    if (!entry || !entry.card.isConnected || entry.card.dataset.state !== 'loading') return;
    entry.card.dataset.state = available ? 'ready' : 'fallback';
    entry.progress.textContent = translate('loading', available ? 'modelReady' : 'modelFallback');
    count++;
    updateStatus();
  };
}
