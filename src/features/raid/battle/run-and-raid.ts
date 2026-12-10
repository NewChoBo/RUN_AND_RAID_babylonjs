import { t } from '#content/locales/locale.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { RaidCommandName } from '#game/raid/session/raid-command.ts';
import { RAID_RESUME_WINDOW_MS, type RaidResumeTicket } from '#game/raid/session/raid-resume.ts';
import type { MusicPlayer } from '../../../platform/browser/audio/music-player.ts';
import { createRaidAudio } from '../../../platform/browser/audio/raid/raid-audio.ts';
import { devicePreferences as device } from '../../../platform/browser/device/preferences.ts';
import {
  clearRaidResume,
  saveRaidResume,
} from '../../../platform/browser/storage/raid/raid-resume.ts';
import type { RoomError } from '../../../platform/photon/raid/raid-room.ts';
import { playableViewport } from '../../launch/viewport-limit.ts';
import { createRaidBattleChat } from '../chat/raid-battle-chat.ts';
import { closeLoadingScreen, showArenaLoading } from '../loading/loading-screen.ts';
import { createRaidCourseLoader } from '../loading/raid-course-loader.ts';
import type { mountMatchMenu } from '../lobby/match-menu.ts';
import { createRaidLobby } from '../lobby/raid-lobby.ts';
import { createRaidBattleAim } from './raid-battle-aim.ts';
import { createRaidBattleFrames } from './raid-battle-frames.ts';
import { createRaidBattleInput } from './raid-battle-input.ts';
import { bindRaidBattleKeys } from './raid-battle-keys.ts';
import type { RaidCourseRequest } from './raid-battle-screen.ts';
import { RaidBattle } from './raid-battle-state.ts';
import { installRaidDiagnostics } from './raid-diagnostics.ts';
import { createRaidHud } from './raid-hud.ts';
import { createRaidLocalSession } from './raid-local-session.ts';
import { createRaidOnlineSession } from './raid-online-session.ts';
import { createRaidReplaySession } from './raid-replay-session.ts';

export function prepareRaid(
  showStartupError: (error: unknown) => void,
  showRoom: () => void,
  matchMenu: ReturnType<typeof mountMatchMenu>,
  music: MusicPlayer,
) {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
  const courseLoader = createRaidCourseLoader(
    canvas,
    () => device.get().fpsLimit,
    () => aim.resize(),
  );
  const preferences = device.get();
  const audio = createRaidAudio(music);

  let chosenHero: HeroId = 'hammer';
  let offline = false;
  let offlinePick: HeroId | null = null;
  let soloOutfit: string | undefined;
  let soloRageLoadout: RaidBattleLoadout | undefined;
  let soloBots: readonly (HeroId | undefined)[] = [];
  canvas.setAttribute('aria-label', t('raid', 'canvas'));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const battle = new RaidBattle();
  const onlineInputBlocked = () =>
    !!battle.round &&
    (battle.reconnecting ||
      battle.paused ||
      hud.settingsOpen() ||
      battleChat.open ||
      document.hidden ||
      !playableViewport.matches);
  const order = (action: RaidCommandName, payload?: unknown) =>
    !onlineInputBlocked() &&
    (battle.room
      ? battle.room.order(action, payload)
      : battle.solo?.dispatch(battle.slot, action, payload));
  const input = createRaidBattleInput(battle, {
    blocked: onlineInputBlocked,
    aiming: () => aim.activeSkill() !== null,
    order,
    hidePreview: () => aim.hidePreview(),
    lessonJumped(lesson) {
      frames.resetTutorialTime();
      local.syncTutorial(lesson);
      hud.update(battle.match, null, battle.slot);
    },
    jumped: () => hud.update(battle.match, null, battle.slot),
  });
  function syncCanvasInput(focus = false) {
    canvas.inert = (!!battle.tutorial && !battle.tutorial.controls.move) || onlineInputBlocked();
    if (focus && !canvas.inert) canvas.focus({ preventScroll: true });
  }
  function openChat() {
    if (
      !battle.round ||
      (battle.phase !== 'playing' && battle.phase !== 'countdown') ||
      hud.settingsOpen()
    )
      return;
    input.release();
    battleChat.show();
  }
  function closeSettings() {
    if (battle.phase === 'paused') frames.resume();
    else if (battle.round && (battle.phase === 'playing' || battle.phase === 'countdown')) {
      hud.hideSettings();
      syncCanvasInput(true);
    }
  }
  function toggleMatchPause() {
    if (battle.phase !== 'playing' || battle.match.result) return;
    const paused = !battle.paused;
    if (battle.room?.setPaused(paused)) frames.applyMatchPause(paused);
  }
  function onInputLost() {
    if (battle.phase === 'replay') replaySession.playback?.pause();
    else if (battle.round) {
      if (battle.phase !== 'playing' && battle.phase !== 'countdown') return;
      input.release();
      hud.releaseControls(true);
      syncCanvasInput();
    } else frames.openSettings();
  }
  // Prepare the arena before joining Photon so renderer startup cannot delay an online round.
  async function prepareCourse({
    roster,
    replay = false,
    trainingHero,
    background = false,
  }: RaidCourseRequest) {
    if (courseLoader.current && !roster && !trainingHero) return courseLoader.current;
    const token = battle.attempt;
    battle.phase = 'loading';
    audio.music.stop();
    const screen = background
      ? undefined
      : showArenaLoading(() => {
          if (replay) location.hash = '/history';
          else resetLobby();
        }, roster);
    try {
      const arena = await courseLoader.prepare({
        roster,
        trainingHero,
        modelPrepared: screen?.modelPrepared,
        progress: screen?.progress,
        prepareSounds: audio.prepareHeroes,
        roundStartsAt: () => battle.clock?.startsAt,
        isCurrent: () => token === battle.attempt,
      });
      if (token === battle.attempt && battle.phase === 'loading') return arena;
    } catch (error) {
      if (token === battle.attempt) {
        if (replay) replaySession.fail();
        else {
          resetLobby();
          showStartupError(error);
        }
      }
    } finally {
      if (token === battle.attempt && battle.phase === 'loading') {
        if (!background) closeLoadingScreen();
        battle.phase = 'setup';
      }
    }
  }
  function begin() {
    if (
      battle.room ||
      !playableViewport.matches ||
      (battle.phase !== 'setup' && battle.phase !== 'finished')
    )
      return;
    return local.launchSolo(chosenHero, soloBots, soloOutfit, soloRageLoadout);
  }
  const aim = createRaidBattleAim(canvas, {
    get course() {
      return courseLoader.require();
    },
    get match() {
      return battle.match;
    },
    get slot() {
      return battle.slot;
    },
    get hud() {
      return hud;
    },
    get playing() {
      return battle.phase === 'playing';
    },
    get blocked() {
      return onlineInputBlocked();
    },
    get tutorialSkill() {
      return battle.tutorial?.controls.skill;
    },
    get dragAim() {
      return device.get().skillAim === 'drag';
    },
    submit(payload, token) {
      if (token && battle.room) {
        return battle.room.order('cast', payload, token.id, token.interruptions)
          ? 'sent'
          : 'rejected';
      }
      return order('cast', payload) ? 'applied' : 'rejected';
    },
    ping: (target) => {
      order('call', target);
    },
  });
  const hud = createRaidHud(
    {
      steer: input.steer,
      clearPreview: () => courseLoader.current?.showAim(null),
      beginPadAim: aim.begin,
      dragAim: aim.drag,
      preview: aim.preview,
      aimSensitivity: () => device.get().sensitivity,
      jump: input.jump,
      repeatCast: aim.repeat,
      ping(intent) {
        if (battle.phase === 'playing' && aim.keyboardSkill === null && hud.aimPad.skill === null)
          order('call', intent);
      },
      drop: aim.drop,
      skill: aim.cast,
      openSettings: () => frames.openSettings(),
      openChat,
      closeSettings,
      toggleMatchPause,
      retry: begin,
      retryTutorial: () => local.retryTutorial(),
      changeTrainingHero: (hero) => void local.launchTraining(hero),
      leave: () => {
        location.hash = '/home';
      },
    },
    canvas,
  );
  function drawOffline() {
    audio.music.play('draft');
    lobby.room(
      '',
      [{ actor: 1, hero: offlinePick, outfit: soloOutfit, rageLoadout: soloRageLoadout }],
      1,
      true,
      null,
      true,
    );
  }
  const battleChat = createRaidBattleChat(
    (text, channel) => battle.room?.chat(text, channel) === true,
    () => {
      if (battle.phase === 'playing' || battle.phase === 'countdown')
        syncCanvasInput(!battleChat.open);
    },
  );
  const lobby = createRaidLobby(document.querySelector<HTMLElement>('#menu-actions')!, matchMenu, {
    connect: (code, entry) => void connect(code, entry),
    training() {
      showRoom();
      void local.launchTraining(chosenHero);
    },
    tutorial() {
      showRoom();
      void local.launchTutorial();
    },
    cancelMatch() {
      resetLobby(undefined, true);
      if (location.hash === '#/ready') location.hash = '/home';
      else document.querySelector<HTMLAnchorElement>('a.play')!.focus({ preventScroll: true });
    },
    practice() {
      showRoom();
      offline = true;
      offlinePick = null;
      soloOutfit = undefined;
      soloRageLoadout = undefined;
      drawOffline();
    },
    start(botPicks) {
      soloBots = botPicks ? [...botPicks] : [];
      if (offline && offlinePick) {
        chosenHero = offlinePick;
        void begin();
      } else battle.room?.start();
    },
    pick(hero, outfit, rageLoadout) {
      if (offline) {
        offlinePick = hero;
        soloOutfit = outfit;
        soloRageLoadout = rageLoadout;
        drawOffline();
      } else battle.room?.pick(hero, outfit, rageLoadout);
    },
    selected: () => chosenHero,
    prefer: (hero, outfit, rageLoadout) => battle.room?.prefer(hero, outfit, rageLoadout),
    chat(text, channel) {
      if (offline) lobby.chat(1, text, 'team');
      else return battle.room?.chat(text, channel) === true;
    },
    leave: () => resetLobby(),
  });

  const screen = { canvas, courseLoader, hud, audio, aim, input };
  const frames = createRaidBattleFrames(battle, screen, reducedMotion, {
    syncCanvasInput,
    onlineInputBlocked,
    syncTutorial: (lesson) => local.syncTutorial(lesson),
    closePicker: lobby.closePicker,
    resetChat: battleChat.reset,
  });
  const local = createRaidLocalSession(battle, screen, frames, prepareCourse, lobby.close);
  const replaySession = createRaidReplaySession(battle, screen, prepareCourse);
  const connect = createRaidOnlineSession(battle, screen, {
    lobby,
    battleChat,
    frames,
    prepareCourse,
    showRoom,
    resetLobby,
    syncCanvasInput,
    launchSolo(hero, outfit, loadout) {
      chosenHero = hero;
      soloOutfit = outfit;
      soloRageLoadout = loadout;
      void local.launchSolo(hero, soloBots, outfit, loadout);
    },
  });
  function resetLobby(reason?: RoomError, exiting = false) {
    audio.music.stop();
    replaySession.dispose();
    battle.recorder = undefined;
    battle.timeline = undefined;
    battle.tutorial = undefined;
    input.clearJets();
    audio.suspend();
    battle.attempt++;
    if (battle.phase === 'loading') closeLoadingScreen();
    battle.clock?.stop();
    battle.clock = undefined;
    battle.room?.close();
    battle.room = undefined;
    if (battle.resumeTicket) clearRaidResume(battle.resumeTicket);
    battle.resumeTicket = undefined;
    battle.reconnecting = false;
    battle.round = undefined;
    battle.solo = undefined;
    battle.currentMatch = undefined;
    battle.phase = 'setup';
    battle.slot = 0;
    aim.resetKeyboard();
    aim.drag.forget();
    input.clearMovement();
    hud.reset();
    hud.setChatAvailable(false);
    battleChat.reset();
    courseLoader.dispose();
    offline = false;
    offlinePick = null;
    soloBots = [];
    canvas.inert = true;
    document.getElementById('overlay')!.hidden = location.hash !== '#/ready';
    if (exiting) lobby.close();
    else lobby.reset(reason);
  }
  window.addEventListener('pagehide', (event) => {
    if (event.persisted && battle.phase === 'replay') {
      replaySession.playback?.pause();
      return;
    }
    battle.clock?.stop();
    if (battle.room && battle.resumeTicket && !battle.round?.match.result) {
      saveRaidResume({
        ...battle.resumeTicket,
        expiresAt: battle.reconnecting
          ? battle.resumeTicket.expiresAt
          : Date.now() + RAID_RESUME_WINDOW_MS,
      });
      battle.room.close(true);
      frames.stop();
      if (event.persisted)
        window.addEventListener('pageshow', () => location.reload(), { once: true });
      return;
    }
    if (
      battle.room ||
      offline ||
      battle.tutorial ||
      (battle.phase !== 'setup' && battle.currentMatch?.training) ||
      battle.phase === 'loading' ||
      battle.phase === 'replay'
    )
      resetLobby(undefined, location.hash !== '#/ready');
    else battle.attempt++;
  });
  installRaidDiagnostics(() => ({
    started: battle.phase !== 'setup' && battle.phase !== 'loading',
    paused: battle.phase === 'paused' || battle.paused,
    settingsOpen: hud.settingsOpen(),
    reconnecting: battle.reconnecting,
    match: battle.phase === 'replay' ? replaySession.playback?.match : battle.currentMatch,
    slot:
      battle.phase === 'replay' ? (replaySession.playback?.viewSlot ?? battle.slot) : battle.slot,
    online: !!battle.round,
    host: !!battle.room?.host,
    replay: battle.phase === 'replay',
    course: courseLoader.current,
  }));
  bindRaidBattleKeys(canvas, preferences.bindings, {
    get phase() {
      return battle.phase === 'playing' || battle.phase === 'countdown' || battle.phase === 'paused'
        ? battle.phase
        : undefined;
    },
    get chatOpen() {
      return battleChat.open;
    },
    get inRoom() {
      return !!battle.round;
    },
    get blocked() {
      return onlineInputBlocked();
    },
    pressMove: (action, code) => input.hold(action, true, code),
    releaseMove: (code) => {
      if (input.holds(code)) input.hold('', false, code);
    },
    jump: (down) => input.jump(down, 'key'),
    escape() {
      if (battle.phase === 'paused') closeSettings();
      else if (aim.activeSkill() === null && battle.tutorial?.controls.pause !== false)
        frames.openSettings();
    },
    chat: openChat,
    ping: aim.ping,
    cast: aim.cast,
    repeat: aim.repeat,
  });
  window.addEventListener('blur', onInputLost);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (battle.phase === 'ending') frames.showResultSheet();
      else onInputLost();
    } else if (battle.round && (battle.phase === 'playing' || battle.phase === 'countdown'))
      syncCanvasInput();
  });
  playableViewport.addEventListener('change', () => {
    if (!playableViewport.matches) {
      if (battle.phase === 'ending') frames.showResultSheet();
      else onInputLost();
    } else if (battle.round && (battle.phase === 'playing' || battle.phase === 'countdown'))
      syncCanvasInput();
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && battle.phase === 'ending') frames.showResultSheet();
  });
  return {
    get matchmaking() {
      return lobby.matchmaking;
    },
    enter: lobby.open,
    enterReplay: replaySession.enter,
    resume: (ticket: RaidResumeTicket) =>
      void connect(ticket.room, ticket.quick ? 'quick' : 'join', ticket),
    exit: () => resetLobby(undefined, true),
  };
}
