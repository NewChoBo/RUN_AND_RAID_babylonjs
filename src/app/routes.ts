import { t } from '#content/locales/locale.ts';
import '../features/lobby/home/home.ts';
import {
  openThirdPersonCombat,
  thirdPersonCombat,
} from '../features/third-person/third-person-combat.ts';
import { openMapEditor } from '../features/map-editor/map-editor.ts';
import { testEditorMap } from '../features/map-editor/map-playtest.ts';
import { createPracticeFields } from '../features/combat/practice-fields.ts';
import { createSurvivalField } from '../features/survivors/survival-field.ts';
import { installLobbyChat } from '../features/lobby/chat/lobby-chat.ts';
import type { prepareRaid } from '../features/raid/battle/run-and-raid.ts';
import type { RaidReplaySource } from '#game/raid/replay/raid-replay.ts';
import type { RaidResumeTicket } from '#game/raid/session/raid-resume.ts';
import { readRaidResume } from '../platform/browser/storage/raid/raid-resume.ts';
import { showRaidResumePrompt } from '../features/raid/lobby/raid-resume-prompt.ts';
import {
  replaceGameUrl,
  replayIdFromHash,
  syncGameUrl,
} from '../platform/browser/navigation/game-navigation.ts';
import { launchScreen, showTitleScreen } from '../features/launch/title-screen.ts';
import { installSettings } from '../features/settings/settings.ts';
import { createMusicPlayer } from '../platform/browser/audio/music-player.ts';
import { bindAudioUnlock } from '../platform/browser/audio/effect-player.ts';
import { mountMatchMenu } from '../features/raid/lobby/match-menu.ts';
import { installViewportLimit } from '../features/launch/viewport-limit.ts';

const music = createMusicPlayer();
bindAudioUnlock(music.unlock);
const lobbyTrack = './assets/music/lobby/woodland-fantasy.mp3';
const survivalTrack = './assets/music/survivors/wasteland-overdrive.mp3';

const lobby = document.querySelector<HTMLElement>('.lobby')!;
const overlay = document.querySelector<HTMLElement>('#overlay')!;
const matchMenu = mountMatchMenu(document.querySelector<HTMLDialogElement>('#match-menu')!, () => {
  matchMenu.close();
  if (location.hash === '#/ready') location.hash = '/home';
  else if (location.hash === '#/home') play.focus({ preventScroll: true });
});
const library = document.querySelector<HTMLElement>('#library')!;
const home = document.querySelector<HTMLButtonElement>('[data-home]')!;
const shop = document.querySelector<HTMLButtonElement>('[data-shop]')!;
const historyButton = document.querySelector<HTMLButtonElement>('[data-history]')!;
const historyPanel = document.querySelector<HTMLElement>('#match-history')!;
const gallery = document.querySelector<HTMLElement>('#shop-gallery')!;
const play = document.querySelector<HTMLAnchorElement>('a.play')!;

let raid: ReturnType<typeof prepareRaid> | undefined;
let fieldSession: AbortController | undefined;
let routeGeneration = 0;
let activeReplay: string | null = null;
let pendingResume: RaidResumeTicket | undefined;
let fileReplay: { id: string; source: RaidReplaySource } | undefined;
const lobbyRoutes: Record<
  string,
  'ready' | 'assets' | 'shop' | 'history' | 'survival' | 'third-person' | 'map-editor'
> = {
  '#/ready': 'ready',
  '#/assets': 'assets',
  '#/shop': 'shop',
  '#/history': 'history',
  '#/survival': 'survival',
  '#/third-person': 'third-person',
  '#/map-editor': 'map-editor',
};

function openReplayFile(source: RaidReplaySource) {
  const id = 'file-' + crypto.getRandomValues(new Uint32Array(4)).join('-');
  fileReplay = { id, source };
  location.hash = '/replay/' + id;
}

function reportRaidStartupError(error: unknown) {
  console.error(error);
  matchMenu.showStartupError();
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
      raid ??= prepareRaid(reportRaidStartupError, showRaidRoom, matchMenu, music);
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
  const field = screen === 'survival' || screen === 'third-person' || screen === 'map-editor';
  const leavingField =
    lobby.dataset.screen === 'survival' ||
    lobby.dataset.screen === 'third-person' ||
    lobby.dataset.screen === 'map-editor';
  fieldSession?.abort();
  fieldSession = undefined;
  if (screen === 'replay' || field || (leavingRaid && !raid?.matchmaking)) raid?.exit();
  if (screen === 'replay') music.stop();
  else music.play(lobbyTrack);
  matchMenu.close();
  activeReplay = replayId;
  lobby.dataset.screen = screen;
  lobby.hidden = field;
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
    'third-person': 'thirdPersonCombat',
    'map-editor': 'mapEditor',
  } as const;
  document.title = t('ui', 'gameName') + ' · ' + t('ui', titleKey[screen]);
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
  } else if (field) {
    fieldSession = new AbortController();
    const exit = () => {
      location.hash = '/home';
    };
    const fields = createPracticeFields(fieldSession.signal);
    const survivors = createSurvivalField(fields, fieldSession.signal, exit, (running) =>
      music.play(running ? survivalTrack : lobbyTrack),
    );
    if (screen === 'map-editor')
      openMapEditor(fieldSession.signal, exit, (map, lifetime, back) =>
        testEditorMap(lifetime, back, fields.training, map, thirdPersonCombat),
      );
    else if (screen === 'third-person')
      openThirdPersonCombat(fieldSession.signal, exit, [survivors.survival, fields.training]);
    else survivors.openSurvival();
  } else if (screen === 'history') {
    historyPanel.querySelector('h1')?.focus({ preventScroll: true });
    void import('../features/raid/replay/match-history.ts').then(({ showMatchHistory }) => {
      if (!historyPanel.hidden) void showMatchHistory(openReplayFile);
    });
  } else if (screen === 'shop') {
    void import('../features/raid/shop/raid-shop.ts');
  } else if (screen === 'assets') {
    void import('../features/lobby/asset-library/asset-library.ts');
  } else if (leavingRaid || leavingField) {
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
