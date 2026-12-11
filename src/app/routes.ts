import { t } from '#content/locales/locale.ts';
import '../features/lobby/home/home.ts';
import { openMapEditor } from '../features/map-editor/map-editor.ts';
import { testEditorMap } from '../features/map-editor/map-playtest.ts';
import { createPracticeFields } from '../features/combat/practice-fields.ts';
import { openTeamDeathmatch } from '../features/combat/team-deathmatch.ts';
import { installLobbyChat } from '../features/lobby/chat/lobby-chat.ts';
import {
  replaceGameUrl,
  replayIdFromHash,
  syncGameUrl,
} from '../platform/browser/navigation/game-navigation.ts';
import { launchScreen, showTitleScreen } from '../features/launch/title-screen.ts';
import { installSettings } from '../features/settings/settings.ts';
import { createMusicPlayer } from '../platform/browser/audio/music-player.ts';
import { bindAudioUnlock } from '../platform/browser/audio/effect-player.ts';
import { installViewportLimit } from '../features/launch/viewport-limit.ts';
import { installPlayStats, type PlayStats } from '../platform/browser/stats/play-stats.ts';
import { unityDesktop } from '../platform/browser/rendering/native-shell.ts';
import { battleRenderer } from '../platform/browser/device/battle-settings.ts';
import { askPlayStatsConsent } from '../features/launch/play-stats-consent.ts';
import { modes } from './modes.ts';

const music = createMusicPlayer();
bindAudioUnlock(music.unlock);
const lobbyTrack = './assets/music/lobby/woodland-fantasy.mp3';

const lobby = document.querySelector<HTMLElement>('.lobby')!;
const overlay = document.querySelector<HTMLElement>('#overlay')!;
/** The mode behind the lobby's room, replay, history and shop screens. */
const match = modes.match({
  music,
  openRoom() {
    location.hash = '/ready';
  },
  showRoom() {
    if (location.hash !== '#/ready') location.hash = '/ready';
    route(false);
  },
  menuDismissed() {
    if (location.hash === '#/ready') location.hash = '/home';
    else if (location.hash === '#/home') play.focus({ preventScroll: true });
  },
  openReplay(id) {
    location.hash = '/replay/' + id;
  },
});
const library = document.querySelector<HTMLElement>('#library')!;
const home = document.querySelector<HTMLButtonElement>('[data-home]')!;
const shop = document.querySelector<HTMLButtonElement>('[data-shop]')!;
const historyButton = document.querySelector<HTMLButtonElement>('[data-history]')!;
const historyPanel = document.querySelector<HTMLElement>('#match-history')!;
const gallery = document.querySelector<HTMLElement>('#shop-gallery')!;
const play = document.querySelector<HTMLAnchorElement>('a.play')!;

let fieldSession: AbortController | undefined;
let routeGeneration = 0;
let activeReplay: string | null = null;
let stats: PlayStats | undefined;
const lobbyRoutes: Record<
  string,
  | 'ready'
  | 'assets'
  | 'shop'
  | 'history'
  | 'survival'
  | 'third-person'
  | 'deathmatch'
  | 'map-editor'
> = {
  '#/ready': 'ready',
  '#/assets': 'assets',
  '#/shop': 'shop',
  '#/history': 'history',
  '#/survival': 'survival',
  '#/third-person': 'third-person',
  '#/deathmatch': 'deathmatch',
  '#/map-editor': 'map-editor',
};

function enterMatch(replayId: string | null, generation: number, hash: string) {
  return match.enter(replayId, () => routeGeneration === generation && location.hash === hash);
}

function screenOf(hash: string) {
  return replayIdFromHash(hash) !== null ? 'replay' : (lobbyRoutes[hash] ?? 'home');
}

function route(openReadyMenu = true) {
  const hash = location.hash;
  const replayId = replayIdFromHash(hash);
  const screen = screenOf(hash);
  if (lobby.dataset.screen === screen && replayId === activeReplay) return;
  const generation = ++routeGeneration;
  const leavingMatch = lobby.dataset.screen === 'ready' || lobby.dataset.screen === 'replay';
  const fieldScreens: readonly string[] = ['survival', 'third-person', 'deathmatch', 'map-editor'];
  const field = fieldScreens.includes(screen);
  const leavingField = fieldScreens.includes(lobby.dataset.screen ?? '');
  fieldSession?.abort();
  fieldSession = undefined;
  if (screen === 'replay' || field || (leavingMatch && !match.matchmaking)) match.exit();
  if (screen === 'replay') music.stop();
  else music.play(lobbyTrack);
  match.closeMenu();
  activeReplay = replayId;
  lobby.dataset.screen = screen;
  stats?.enter(screen);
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
    deathmatch: 'teamDeathmatch',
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
    if (screen === 'replay' || openReadyMenu) void enterMatch(replayId, generation, hash);
  } else if (field) {
    fieldSession = new AbortController();
    const exit = () => {
      location.hash = '/home';
    };
    const fields = createPracticeFields(fieldSession.signal);
    const survivors = modes.survivors.createField(fields, fieldSession.signal, exit, (running) =>
      music.play(running ? modes.survivors.track : lobbyTrack),
    );
    if (screen === 'map-editor')
      openMapEditor(fieldSession.signal, exit, (map, lifetime, back) =>
        testEditorMap(lifetime, back, fields.training, map, modes.thirdPerson.combat),
      );
    else if (screen === 'deathmatch')
      openTeamDeathmatch(fieldSession.signal, exit, [modes.thirdPerson.deathmatch]);
    else if (screen === 'third-person')
      modes.thirdPerson.open(fieldSession.signal, exit, [survivors.survival, fields.training]);
    else survivors.openSurvival();
  } else if (screen === 'history') {
    historyPanel.querySelector('h1')?.focus({ preventScroll: true });
    match.showHistory(historyPanel);
  } else if (screen === 'shop') {
    match.openShop();
  } else if (screen === 'assets') {
    void import('../features/lobby/asset-library/asset-library.ts');
  } else if (leavingMatch || leavingField) {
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
  void enterMatch(null, routeGeneration, location.hash);
});
export function openInitialRoute() {
  // Only the Cloudflare build has the endpoint. The dev server, the Unity shell and builds made
  // with `VITE_PLAY_STATS=off` (GitHub Pages) send nothing.
  if (import.meta.env.PROD && !unityDesktop && import.meta.env.VITE_PLAY_STATS !== 'off')
    stats = installPlayStats(location.hash ? screenOf(location.hash) : 'title', battleRenderer());
  window.addEventListener('hashchange', () => route());
  const resume = match.storedResume();
  const offerResume = () => resume?.offer();
  let titleReady: Promise<void> | undefined;
  if (location.hash) {
    const canOfferResume = location.hash === '#/ready' || location.hash === '#/home';
    if (resume && location.hash === '#/ready') {
      const url = new URL(location.href);
      url.hash = '/home';
      replaceGameUrl(url);
    }
    route();
    void askPlayStatsConsent(stats).then(() => {
      if (canOfferResume) offerResume();
    });
  } else {
    titleReady = showTitleScreen(() => {
      const url = new URL(location.href);
      url.hash = '/home';
      replaceGameUrl(url);
      route();
      play.focus({ preventScroll: true });
      void askPlayStatsConsent(stats).then(offerResume);
    });
  }
  installSettings(() => match.matchmaking);
  installLobbyChat(lobby, overlay);
  installViewportLimit(document.querySelector<HTMLDialogElement>('#viewport-limit')!);
  return titleReady;
}
