import { translate } from '#content/locales/locale.ts';
import '../features/lobby/home/home.ts';
import { openSurvivalField } from '../features/survivors/survival-field.ts';
import { installLobbyChat } from '../features/lobby/chat/lobby-chat.ts';
import type { prepareRaid } from '../features/raid/battle/run-and-raid.ts';
import type { RaidReplaySource } from '#game/raid/replay/raid-replay.ts';
import type { RaidResumeTicket } from '#game/raid/session/raid-resume.ts';
import { readRaidResume } from '../platform/browser/storage/raid-resume.ts';
import { showRaidResumePrompt } from '../features/raid/lobby/raid-resume-prompt.ts';
import {
  replaceGameUrl,
  replayIdFromHash,
  syncGameUrl,
} from '../platform/browser/navigation/game-navigation.ts';
import { launchScreen, showTitleScreen } from '../features/launch/title-screen.ts';
import { installSettings } from '../features/settings/settings.ts';
import { installViewportLimit } from '../features/launch/viewport-limit.ts';

const lobby = document.querySelector<HTMLElement>('.lobby')!;
const overlay = document.querySelector<HTMLElement>('#overlay')!;
const matchMenu = document.querySelector<HTMLDialogElement>('#match-menu')!;
const library = document.querySelector<HTMLElement>('#library')!;
const home = document.querySelector<HTMLButtonElement>('[data-home]')!;
const shop = document.querySelector<HTMLButtonElement>('[data-shop]')!;
const historyButton = document.querySelector<HTMLButtonElement>('[data-history]')!;
const historyPanel = document.querySelector<HTMLElement>('#match-history')!;
const gallery = document.querySelector<HTMLElement>('#shop-gallery')!;
const play = document.querySelector<HTMLAnchorElement>('a.play')!;
const startupError = document.querySelector<HTMLElement>('#startup-error')!;
startupError.querySelector('button')!.onclick = () => location.reload();
function dismissMatchMenu() {
  matchMenu.close();
  if (location.hash === '#/ready') location.hash = '/home';
}
matchMenu.querySelector<HTMLButtonElement>('header button')!.onclick = dismissMatchMenu;
matchMenu.addEventListener('cancel', (event) => {
  event.preventDefault();
  dismissMatchMenu();
});

let raid: ReturnType<typeof prepareRaid> | undefined;
let survival: AbortController | undefined;
let routeGeneration = 0;
let activeReplay: string | null = null;
let pendingResume: RaidResumeTicket | undefined;
let fileReplay: { id: string; source: RaidReplaySource } | undefined;
const lobbyRoutes: Record<string, 'ready' | 'assets' | 'shop' | 'history' | 'survival'> = {
  '#/ready': 'ready',
  '#/assets': 'assets',
  '#/shop': 'shop',
  '#/history': 'history',
  '#/survival': 'survival',
};

function openReplayFile(source: RaidReplaySource) {
  const id = 'file-' + crypto.getRandomValues(new Uint32Array(4)).join('-');
  fileReplay = { id, source };
  location.hash = '/replay/' + id;
}

function reportRaidStartupError(error: unknown) {
  console.error(error);
  startupError.hidden = false;
  if (!matchMenu.open) matchMenu.showModal();
}

function showRaidRoom() {
  if (location.hash !== '#/ready') location.hash = '/ready';
  route(false);
}

async function enterRaid(replayId: string | null, generation: number, hash: string) {
  const isCurrent = () => routeGeneration === generation && location.hash === hash;
  try {
    if (!raid) {
      const { prepareRaid } = await import('../features/raid/battle/run-and-raid.ts');
      if (!isCurrent()) return;
      raid ??= prepareRaid(reportRaidStartupError, showRaidRoom);
    }
    if (replayId === null && pendingResume) {
      const ticket = pendingResume;
      pendingResume = undefined;
      raid.resume(ticket);
    } else if (replayId === null) raid.enter();
    else await raid.enterReplay(fileReplay?.id === replayId ? fileReplay.source : replayId);
  } catch (error) {
    if (isCurrent()) reportRaidStartupError(error);
  }
}

function route(openReadyMenu = true) {
  const hash = location.hash;
  const replayId = replayIdFromHash(hash);
  const screen = replayId !== null ? 'replay' : (lobbyRoutes[hash] ?? 'home');
  if (lobby.dataset.screen === screen && replayId === activeReplay) return;
  const generation = ++routeGeneration;
  const leavingRaid = lobby.dataset.screen === 'ready' || lobby.dataset.screen === 'replay';
  const leavingSurvival = lobby.dataset.screen === 'survival';
  survival?.abort();
  survival = undefined;
  if (screen === 'replay' || screen === 'survival' || (leavingRaid && !raid?.matchmaking))
    raid?.exit();
  matchMenu.close();
  activeReplay = replayId;
  lobby.dataset.screen = screen;
  lobby.hidden = screen === 'survival';
  document.body.classList.toggle('raid-mode', screen === 'ready' || screen === 'replay');
  overlay.hidden = screen !== 'ready';
  library.hidden = screen !== 'assets';
  gallery.hidden = screen !== 'shop';
  historyPanel.hidden = screen !== 'history';
  const titleKey = {
    home: 'lobby',
    ready: 'lobby',
    assets: 'assets',
    shop: 'shop',
    history: 'matchHistory',
    replay: 'historyReplay',
    survival: 'experimentOpenField',
  } as const;
  document.title = translate('ui', 'gameName') + ' · ' + translate('ui', titleKey[screen]);
  syncGameUrl();
  for (const [button, name] of [
    [home, 'home'],
    [shop, 'shop'],
    [historyButton, 'history'],
  ] as const) {
    button.classList.toggle('current', screen === name);
    if (screen === name) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (screen === 'ready' || screen === 'replay') {
    if (screen === 'replay' || openReadyMenu) void enterRaid(replayId, generation, hash);
  } else if (screen === 'survival') {
    survival = new AbortController();
    openSurvivalField(survival.signal, () => {
      location.hash = '/home';
    });
  } else if (screen === 'history') {
    historyPanel.querySelector('h1')?.focus({ preventScroll: true });
    void import('../features/raid/replay/match-history.ts').then(({ showMatchHistory }) => {
      if (!historyPanel.hidden) void showMatchHistory(openReplayFile);
    });
  } else if (screen === 'shop') {
    void import('../features/raid/shop/raid-shop.ts');
  } else if (screen === 'assets') {
    void import('../features/lobby/asset-library/asset-library.ts');
  } else if (leavingRaid || leavingSurvival) {
    play.focus({ preventScroll: true });
  }
  if (launchScreen.open) {
    launchScreen.close();
    lobby.inert = false;
  }
}
home.addEventListener('click', () => {
  location.hash = '/home';
});
shop.onclick = () => {
  location.hash = '/shop';
};
historyButton.onclick = () => {
  location.hash = '/history';
};
play.addEventListener('click', (event) => {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
    return;
  event.preventDefault();
  void enterRaid(null, routeGeneration, location.hash);
});
export function openInitialRoute() {
  window.addEventListener('hashchange', () => route());
  const ticket = readRaidResume();
  const offerResume = () => {
    if (!ticket || ticket.expiresAt <= Date.now()) return;
    showRaidResumePrompt(() => {
      pendingResume = ticket;
      location.hash = '/ready';
    });
  };
  let titleReady: Promise<void> | undefined;
  if (location.hash) {
    const canOfferResume = location.hash === '#/ready' || location.hash === '#/home';
    if (ticket && location.hash === '#/ready') {
      const url = new URL(location.href);
      url.hash = '/home';
      replaceGameUrl(url);
    }
    route();
    if (canOfferResume) offerResume();
  } else {
    titleReady = showTitleScreen(() => {
      const url = new URL(location.href);
      url.hash = '/home';
      replaceGameUrl(url);
      route();
      play.focus({ preventScroll: true });
      offerResume();
    });
  }
  installSettings(() => raid?.matchmaking ?? false);
  installLobbyChat(lobby, overlay);
  installViewportLimit(document.querySelector<HTMLDialogElement>('#viewport-limit')!);
  return titleReady;
}
