import type { mountMatchMenu } from '../lobby/match-menu.ts';
import { canPressJump } from '#game/raid/movement/air-movement.ts';
import {
  raidMovementInput,
  raidSteeringStrength,
} from '#game/raid/movement/raid-movement-input.ts';
import { RaidRound, raidRoundHeroes } from '#game/raid/session/raid-round.ts';
import { RAID_RESUME_WINDOW_MS, type RaidResumeTicket } from '#game/raid/session/raid-resume.ts';
import { loadRaidHeroes } from '#game/raid/heroes/hero-catalog.ts';
import { activeTeamCall, type RaidView } from '#game/raid/raid-view.ts';
import type {
  RaidEntry,
  RaidRoom,
  RaidRoomCallbacks,
  RoomError,
} from '../../../platform/photon/raid-room.ts';
import { createRaidLobby } from '../lobby/raid-lobby.ts';
import { t } from '#content/locales/locale.ts';
import { RaidMatch, raidRunnerHeight, type RaidHero } from '#game/raid/raid-match.ts';
import { practiceRoster } from '#game/raid/session/raid-draft.ts';
import { RaidTutorial } from '#game/raid/tutorial/raid-tutorial.ts';
import { RAID_TUTORIAL_MATCH } from '#content/raid/battle/tutorial-match.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import {
  resultBannerMs,
  startDelayMs,
  wreckAfterBannerMs,
} from '#content/raid/session/match-format.ts';
import type { RaidCommandName } from '#game/raid/session/raid-command.ts';
import { RaidSimulation } from '#game/raid/session/raid-simulation.ts';
import { millisecondsToTicks } from '#game/session/tick-time.ts';
import { FixedTickStepper } from '#game/session/fixed-tick-stepper.ts';
import type { RaidReplaySource } from '#game/raid/replay/raid-replay.ts';
import { RaidReplayRecorder } from '#game/raid/replay/raid-replay-recorder.ts';
import { loadRaidReplay, saveRaidRecord } from '../../../platform/browser/storage/raid-history.ts';
import { clearRaidResume, saveRaidResume } from '../../../platform/browser/storage/raid-resume.ts';
import type { createRaidPlayback } from '../replay/raid-replay-playback.ts';
import { showReplayError } from '../replay/raid-replay-controls.ts';
import type { openRaidCourse } from '../../../platform/babylon/raid/raid-course.ts';
import { devicePreferences as device } from '../../../platform/browser/device/preferences.ts';
import { RenderFps } from '../../../platform/browser/performance/render-fps.ts';
import { createRaidAudio } from '../../../platform/browser/audio/raid-audio.ts';
import { createRaidHud } from './raid-hud.ts';
import { createRaidBattleAim } from './raid-battle-aim.ts';
import { bindRaidBattleKeys } from './raid-battle-keys.ts';
import { createRaidOnlineClock } from './raid-online-clock.ts';
import { playableViewport } from '../../launch/viewport-limit.ts';
import { closeLoadingScreen, showArenaLoading } from '../loading/loading-screen.ts';
import { matchLoadingRoster, type MatchLoadingRoster } from '../loading/match-loading-roster.ts';
import { createRaidBattleChat } from '../chat/raid-battle-chat.ts';
import { RaidReplayTimelineRecorder } from '#game/raid/replay/raid-replay-timeline.ts';

export function prepareRaid(
  showStartupError: (error: unknown) => void,
  showRoom: () => void,
  matchMenu: ReturnType<typeof mountMatchMenu>,
) {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
  type RaidCourse = Awaited<ReturnType<typeof openRaidCourse>>;
  let course: RaidCourse | undefined;
  function activeCourse(): RaidCourse {
    if (!course) throw new Error('Raid course is not ready');
    return course;
  }
  const preferences = device.get();
  const frameRate = new RenderFps();
  const audio = createRaidAudio();
  // Touch browsers grant audio activation on release. Online starts arrive later from the room.
  document.addEventListener('pointerup', audio.unlock, true);
  document.addEventListener('keydown', audio.unlock, true);

  let chosenHero: RaidHero = 'hammer';
  let offline = false;
  let offlinePick: RaidHero | null = null;
  let soloOutfit: string | undefined;
  let soloRageLoadout: RaidBattleLoadout | undefined;
  let soloBots: readonly (RaidHero | undefined)[] = [];
  let matchOutfits: (string | undefined)[] = [];
  canvas.setAttribute('aria-label', t('raid', 'canvas'));
  let match: RaidMatch, solo: RaidSimulation | RaidTutorial;
  let tutorial: RaidTutorial | undefined;
  let recorder: RaidReplayRecorder | undefined;
  let timeline: RaidReplayTimelineRecorder | undefined;
  let playback: ReturnType<typeof createRaidPlayback> | undefined;
  let replayError: HTMLElement | undefined;
  let slot = 0;
  let room: RaidRoom | undefined;
  let resumeTicket: RaidResumeTicket | undefined;
  let reconnecting = false;
  let round: RaidRound | undefined;
  let attempt = 0;
  let onlineClock: ReturnType<typeof createRaidOnlineClock> | undefined;
  const onlinePaused = () => onlineClock?.paused ?? false;
  let onlineRespawning = false;
  let state:
    'setup' | 'loading' | 'countdown' | 'playing' | 'paused' | 'ending' | 'finished' | 'replay' =
    'setup';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let endingStartedAt = 0;
  let countdownMs = 0;
  let lastHudCall: RaidView['calls'][number] = null;
  const localTicks = new FixedTickStepper();
  let previous = 0,
    lastHudTick = -1;
  const pressed = new Map<string, string>();
  const neutralMovement = raidMovementInput(0, 0, false);
  let padInput = neutralMovement;
  const onlineInputBlocked = () =>
    !!round &&
    (reconnecting ||
      onlinePaused() ||
      hud.settingsOpen() ||
      battleChat.open ||
      document.hidden ||
      !playableViewport.matches);
  const order = (action: RaidCommandName, payload?: unknown) =>
    !onlineInputBlocked() &&
    (room ? room.order(action, payload) : solo.dispatch(slot, action, payload));
  function steering() {
    const actions = [...pressed.values()];
    const lateral = Number(actions.includes('right')) - Number(actions.includes('left'));
    const walk = actions.includes('walk');
    const forward = actions.includes('forward');
    if (!lateral && !walk && !forward) return padInput;
    const side = Math.max(-1, Math.min(1, padInput.side + lateral));
    const padStrength = raidSteeringStrength(padInput);
    const x = Math.sin(padInput.yaw) * padStrength + lateral;
    const z = Math.cos(padInput.yaw) * padStrength + Number(forward) - Number(walk);
    return {
      side,
      brake: walk ? 1 : padInput.brake,
      yaw: Math.atan2(x, z),
      steeringStrength: Math.min(1, Math.hypot(x, z)),
    };
  }
  function move() {
    if (
      (state === 'playing' || (state === 'countdown' && room)) &&
      tutorial?.controls.move !== false
    )
      order('move', steering());
  }
  function held(action: string, down: boolean, source: string) {
    if ((state !== 'playing' && state !== 'countdown') || tutorial?.controls.move === false) return;
    if (down) pressed.set(source, action);
    else pressed.delete(source);
    move();
  }
  const jetInputs = new Set<'key' | 'pad'>();
  function evade(down?: boolean, source: 'key' | 'pad' = 'pad') {
    if (down === false) {
      if (jetInputs.delete(source) && !jetInputs.size && state === 'playing') order('jump', false);
      return;
    }
    if (state !== 'playing' || aim.activeSkill() !== null || onlineInputBlocked()) return;
    if (tutorial && tutorial.current !== 'match') {
      if (tutorial.controls.jump && order('jump')) {
        previous = performance.now();
        localTicks.reset();
        syncTutorial(tutorial);
        hud.update(match, null, slot);
      }
      return;
    }
    const r = match.runners[slot]!;
    if (!canPressJump(r)) return;
    const jet = down === true && r.jetFuel !== undefined;
    if (jet) jetInputs.add(source);
    order('jump', jet ? true : undefined);
    hud.update(match, null, slot);
  }
  function syncCanvasInput(focus = false) {
    canvas.inert = (!!tutorial && !tutorial.controls.move) || onlineInputBlocked();
    if (focus && !canvas.inert) canvas.focus({ preventScroll: true });
  }
  function updatePauseControls() {
    hud.setMatchPause(onlinePaused(), state === 'playing' && !!room?.canPause);
  }
  function enterCourse() {
    if (!onlinePaused()) {
      audio.unlock();
      audio.music.play('battle');
    }
    state = countdownMs > 0 ? 'countdown' : 'playing';
    hud.play(Math.ceil(countdownMs / 1000));
    hud.setChatAvailable(!!round);
    updatePauseControls();
    syncCanvasInput(true);
    activeCourse().startRendering(renderFrame);
  }
  function resume() {
    if (!round && !playableViewport.matches) return;
    if (state === 'paused') audio.skipPast(match);
    aim.clearInterrupted();
    previous = performance.now();
    if (onlineClock)
      countdownMs = match.tick > 0 ? 0 : Math.max(0, onlineClock.startsAt - previous);
    frameRate.reset();
    enterCourse();
    hud.update(match, aim.keyboardSkill, slot);
    if (device.get().showPerformance) hud.showPerformance(null, room?.pingMs() ?? null, !!round);
    else hud.hidePerformance();
  }
  function releaseInput() {
    const jet = jetInputs.size > 0;
    const moving = pressed.size > 0 || padInput !== neutralMovement;
    jetInputs.clear();
    pressed.clear();
    padInput = neutralMovement;
    aim.hidePreview();
    if (round) {
      // Send neutral intent even when the local document cannot accept gameplay input.
      if (!onlinePaused()) {
        if (jet) room?.order('jump', false);
        if (moving) room?.order('move', steering());
      }
    } else {
      if (jet) order('jump', false);
      move();
    }
  }
  function openSettings() {
    if (state !== 'playing' && state !== 'countdown') return;
    releaseInput();
    if (round) {
      hud.showSettings(true);
      syncCanvasInput();
      return;
    }
    if (state === 'countdown')
      countdownMs = Math.max(0, countdownMs - (performance.now() - previous));
    state = 'paused';
    audio.suspend();
    activeCourse().stopRendering(renderFrame);
    hud.hidePerformance();
    hud.showSettings(false);
    canvas.inert = true;
  }
  function openChat() {
    if (!round || (state !== 'playing' && state !== 'countdown') || hud.settingsOpen()) return;
    releaseInput();
    battleChat.show();
  }
  function closeSettings() {
    if (state === 'paused') resume();
    else if (round && (state === 'playing' || state === 'countdown')) {
      hud.hideSettings();
      syncCanvasInput(true);
    }
  }
  function applyMatchPause(paused: boolean) {
    const now = performance.now();
    if (!onlineClock?.setPaused(paused, now)) return;
    if (paused) {
      releaseInput();
      audio.suspend();
    } else {
      previous = now;
      frameRate.reset();
      if (state === 'playing' || state === 'countdown') {
        audio.unlock();
        audio.music.play('battle');
      }
    }
    updatePauseControls();
    if (state === 'playing' || state === 'countdown') {
      syncCanvasInput();
      if (paused && state === 'playing') {
        renderCourse(0, 0);
        hud.update(match, aim.keyboardSkill, slot);
      }
    }
  }
  function toggleMatchPause() {
    if (state !== 'playing' || match.result) return;
    const paused = !onlinePaused();
    if (room?.setPaused(paused)) applyMatchPause(paused);
  }
  function onInputLost() {
    if (state === 'replay') playback?.pause();
    else if (round) {
      if (state !== 'playing' && state !== 'countdown') return;
      releaseInput();
      hud.releaseControls(true);
      syncCanvasInput();
    } else openSettings();
  }
  function finishMatch() {
    if (state === 'ending' || state === 'finished' || !match.result) return;
    const inBattle = state === 'playing' || state === 'countdown';
    if (state === 'loading') {
      closeLoadingScreen();
      document.getElementById('overlay')!.hidden = true;
    }
    state = 'ending';
    room?.complete();
    if (resumeTicket) clearRaidResume(resumeTicket);
    resumeTicket = undefined;
    hud.setChatAvailable(false);
    battleChat.reset();
    audio.music.stop();
    saveFinishedMatch();
    onlineClock?.stop();
    jetInputs.clear();
    pressed.clear();
    padInput = neutralMovement;
    aim.clear();
    aim.forgetCursor();
    canvas.inert = true;
    if (inBattle && !document.hidden) audio.update(match, slot);
    if (!inBattle || document.hidden || reducedMotion.matches || !playableViewport.matches) {
      showResultSheet();
      return;
    }
    previous = endingStartedAt = performance.now();
    hud.showEnding(match, slot, !!round, matchOutfits, showResultSheet);
    renderEnding(endingStartedAt);
  }
  function saveFinishedMatch() {
    if (!recorder) return;
    const final = match,
      token = attempt;
    const tape = recorder.finish(final);
    const recordedTimeline = timeline?.finish();
    if (tape && recordedTimeline) tape.timeline = recordedTimeline;
    recorder = undefined;
    timeline = undefined;
    void saveRaidRecord(final, slot, round ? 'online' : 'practice', matchOutfits, tape)
      .then((record) => {
        if (token === attempt && match === final) hud.setRecord(record);
      })
      .catch(() => {
        if (token === attempt && match === final) hud.setRecord(null);
      });
  }
  function showResultSheet() {
    if (state !== 'ending') return;
    state = 'finished';
    activeCourse().stopRendering(renderFrame);
    hud.showResult(match, slot, !!round, matchOutfits);
  }
  function renderEnding(now: number) {
    const elapsedMs = now - endingStartedAt;
    const durationMs =
      resultBannerMs + (match.result?.reason === 'destruction' ? wreckAfterBannerMs : 0);
    if (elapsedMs >= durationMs) {
      showResultSheet();
      return;
    }
    if (elapsedMs >= resultBannerMs && previous - endingStartedAt < resultBannerMs)
      hud.hideEndingBanner();
    const elapsedTicks = millisecondsToTicks(elapsedMs, match.tickRate);
    const course = activeCourse();
    course.renderEnding(
      match,
      elapsedTicks,
      Math.min((now - previous) / 1000, 0.1),
      slot,
      matchOutfits,
      round ? null : slot,
    );
    hud.drawCombatNumbers(
      match.healthChanges,
      match.tick + elapsedTicks,
      slot,
      match.tickRate,
      course.projectHealthChange,
    );
    hud.updateEnding(match, slot, elapsedTicks);
    previous = now;
  }
  // Prepare the arena before joining Photon so renderer startup cannot delay an online round.
  let preparing: { controller: AbortController; ready: Promise<RaidCourse> } | undefined;
  async function prepareCourse({
    roster,
    replay = false,
    trainingHero,
    background = false,
  }: {
    roster?: MatchLoadingRoster;
    replay?: boolean;
    trainingHero?: RaidHero;
    background?: boolean;
  } = {}) {
    if (course && !roster && !trainingHero) return course;
    const token = attempt;
    state = 'loading';
    audio.music.stop();
    const modelPrepared = background
      ? undefined
      : showArenaLoading(() => {
          if (replay) location.hash = '/history';
          else resetLobby();
        }, roster);
    // Warm caches can settle in a microtask. Let players see their line-up on repeat entries.
    const showUntil = performance.now() + 850;
    let cutoff: number | undefined;
    try {
      const heroes =
        roster?.map((seat) => seat.hero) ??
        (trainingHero ? RaidMatch.trainingRoster(trainingHero) : []);
      const [arena] = await Promise.all([course ?? loadCourse(), loadRaidHeroes(heroes)]);
      if (token !== attempt) return;
      if (trainingHero) await arena.prepareRunner(trainingHero);
      if (roster) {
        const models = Promise.all(
          roster.map(async (seat) => {
            const available = await arena.prepareRunner(seat.hero, seat.outfit?.id);
            modelPrepared?.(seat.slot, available);
          }),
        );
        // Preserve time for steering during the authoritative countdown on a slow guest.
        const startsAt = onlineClock?.startsAt;
        const prepared =
          startsAt !== undefined
            ? Promise.race([
                models,
                new Promise<void>((resolve) => {
                  cutoff = window.setTimeout(
                    resolve,
                    Math.max(0, startsAt - performance.now() - 1000),
                  );
                }),
              ])
            : models;
        await Promise.all([
          prepared,
          new Promise<void>((resolve) =>
            window.setTimeout(resolve, Math.max(0, showUntil - performance.now())),
          ),
        ]);
      }
      if (token === attempt && state === 'loading') return arena;
    } catch (error) {
      if (token === attempt) {
        if (replay) failReplay();
        else {
          resetLobby();
          showStartupError(error);
        }
      }
    } finally {
      window.clearTimeout(cutoff);
      if (token === attempt && state === 'loading') {
        if (!background) closeLoadingScreen();
        state = 'setup';
      }
    }
  }
  function loadCourse() {
    if (preparing && !preparing.controller.signal.aborted) return preparing.ready;
    const previous = preparing?.ready;
    const controller = new AbortController();
    const { signal } = controller;
    const ready = (async () => {
      // Let the cancelled attempt release the canvas before creating its replacement.
      await previous?.catch(() => undefined);
      const { openRaidCourse } = await import('../../../platform/babylon/raid/raid-course.ts');
      signal.throwIfAborted();
      const arena = await openRaidCourse(canvas, device.get().fpsLimit, aim.resize, signal);
      if (signal.aborted) {
        arena.dispose();
        signal.throwIfAborted();
      }
      course = arena;
      return arena;
    })().finally(() => {
      if (preparing?.controller === controller) preparing = undefined;
    });
    preparing = { controller, ready };
    return ready;
  }
  function begin() {
    if (room || !playableViewport.matches || (state !== 'setup' && state !== 'finished')) return;
    return launchSolo();
  }
  async function launchSolo() {
    const roster = practiceRoster(chosenHero, soloBots);
    const ready = await prepareCourse({
      roster: matchLoadingRoster(roster, [{ slot: 0, actor: 1, outfit: soloOutfit }], 0),
    });
    if (!ready) return;
    slot = 0;
    matchOutfits = [soloOutfit];
    match = new RaidMatch(roster, ready.viewAspect, [soloRageLoadout ?? {}]);
    recorder = new RaidReplayRecorder();
    solo = new RaidSimulation(match, new Set([slot]), recorder);
    launch();
  }
  async function launchTraining(hero: RaidHero) {
    const switching = (state === 'playing' || state === 'paused') && match.training;
    if (room || round || (!switching && (state !== 'setup' || !playableViewport.matches))) return;
    attempt++;
    lobby.close();
    if (switching) {
      activeCourse().stopRendering(renderFrame);
      aim.clear();
      audio.suspend();
      hud.reset();
    }
    const arena = await prepareCourse({ trainingHero: hero });
    if (!arena) return;
    slot = 0;
    matchOutfits = [];
    recorder = undefined;
    aim.forgetCursor();
    jetInputs.clear();
    solo = new RaidSimulation(RaidMatch.trainingGround(hero, arena.viewAspect), new Set([slot]));
    match = solo.match;
    launch();
  }
  async function launchTutorial() {
    if (room || state !== 'setup' || !playableViewport.matches) return;
    attempt++;
    lobby.close();
    const roster = matchLoadingRoster(RAID_TUTORIAL_MATCH.roster, [{ slot: 0, actor: 1 }], 0);
    const arena = await prepareCourse({ roster });
    if (!arena) return;
    slot = 0;
    matchOutfits = [];
    recorder = undefined;
    solo = tutorial = new RaidTutorial(arena.viewAspect);
    syncTutorial(tutorial);
    launch();
  }
  function syncTutorial(lesson: RaidTutorial) {
    const newMatch = match !== lesson.match;
    if (newMatch || !lesson.controls.move) {
      pressed.clear();
      padInput = neutralMovement;
    }
    if (newMatch) {
      aim.clear();
      lastHudTick = -1;
      match = lesson.match;
      audio.reset();
    }
    hud.setTutorial(lesson.current);
    if (state === 'playing') canvas.inert = !lesson.controls.move;
  }
  function retryTutorial() {
    if (state !== 'playing' || !tutorial?.retry()) return;
    syncTutorial(tutorial);
    launch();
  }
  function launch() {
    audio.reset();
    hud.setRecord();
    lobby.closePicker();
    pressed.clear();
    padInput = neutralMovement;
    aim.resetKeyboard();
    localTicks.reset();
    activeCourse().showAim(null);
    lastHudTick = -1;
    countdownMs = match.training ? 0 : startDelayMs;
    lastHudCall = null;
    document.getElementById('overlay')!.hidden = true;
    hud.update(match, null, slot);
    renderCourse(0, 0, match.tick > 0 ? undefined : 0);
    if (round || playableViewport.matches) resume();
    else {
      state = 'paused';
      hud.showSettings(false);
    }
  }
  const aim = createRaidBattleAim(canvas, {
    get course() {
      return activeCourse();
    },
    get match() {
      return match;
    },
    get slot() {
      return slot;
    },
    get hud() {
      return hud;
    },
    get playing() {
      return state === 'playing';
    },
    get blocked() {
      return onlineInputBlocked();
    },
    get tutorialSkill() {
      return tutorial?.controls.skill;
    },
    submit(payload, token) {
      if (token && room) {
        return room.order('cast', payload, token.id, token.interruptions) ? 'sent' : 'rejected';
      }
      return order('cast', payload) ? 'applied' : 'rejected';
    },
    ping: (target) => {
      order('call', target);
    },
  });
  const hud = createRaidHud(
    {
      steer({ side, brake, yaw, steeringStrength }) {
        if (
          (state !== 'playing' && state !== 'countdown') ||
          tutorial?.controls.move === false ||
          onlineInputBlocked()
        )
          return;
        if (
          padInput.side === side &&
          padInput.brake === brake &&
          padInput.yaw === yaw &&
          padInput.steeringStrength === steeringStrength
        )
          return;
        padInput =
          side || brake || yaw || steeringStrength
            ? { side, brake, yaw, steeringStrength }
            : neutralMovement;
        move();
      },
      clearPreview: () => course?.showAim(null),
      beginPadAim: aim.begin,
      preview: aim.preview,
      aimSensitivity: () => device.get().sensitivity,
      jump: evade,
      repeatCast: aim.repeat,
      ping(intent) {
        if (state === 'playing' && aim.keyboardSkill === null && hud.aimPad.skill === null)
          order('call', intent);
      },
      drop: aim.drop,
      skill: aim.cast,
      openSettings,
      openChat,
      closeSettings,
      toggleMatchPause,
      retry: begin,
      retryTutorial,
      changeTrainingHero: (hero) => void launchTraining(hero),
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
    (text, channel) => room?.chat(text, channel) === true,
    () => {
      if (state === 'playing' || state === 'countdown') syncCanvasInput(!battleChat.open);
    },
  );
  const lobby = createRaidLobby(document.querySelector<HTMLElement>('#menu-actions')!, matchMenu, {
    connect: (code, entry) => void connect(code, entry),
    training() {
      showRoom();
      void launchTraining(chosenHero);
    },
    tutorial() {
      showRoom();
      void launchTutorial();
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
      } else room?.start();
    },
    pick(hero, outfit, rageLoadout) {
      if (offline) {
        offlinePick = hero;
        soloOutfit = outfit;
        soloRageLoadout = rageLoadout;
        drawOffline();
      } else room?.pick(hero, outfit, rageLoadout);
    },
    selected: () => chosenHero,
    prefer: (hero, outfit, rageLoadout) => room?.prefer(hero, outfit, rageLoadout),
    chat(text, channel) {
      if (offline) lobby.chat(1, text, 'team');
      else return room?.chat(text, channel) === true;
    },
    leave: () => resetLobby(),
  });
  function resetLobby(reason?: RoomError, exiting = false) {
    audio.music.stop();
    playback?.dispose();
    playback = undefined;
    replayError?.remove();
    replayError = undefined;
    recorder = undefined;
    timeline = undefined;
    tutorial = undefined;
    jetInputs.clear();
    audio.suspend();
    attempt++;
    if (state === 'loading') closeLoadingScreen();
    onlineClock?.stop();
    onlineClock = undefined;
    room?.close();
    room = undefined;
    if (resumeTicket) clearRaidResume(resumeTicket);
    resumeTicket = undefined;
    reconnecting = false;
    round = undefined;
    state = 'setup';
    slot = 0;
    aim.resetKeyboard();
    pressed.clear();
    hud.reset();
    hud.setChatAvailable(false);
    battleChat.reset();
    course?.showAim(null);
    course?.dispose();
    course = undefined;
    preparing?.controller.abort();
    offline = false;
    offlinePick = null;
    soloBots = [];
    canvas.inert = true;
    document.getElementById('overlay')!.hidden = location.hash !== '#/ready';
    if (exiting) lobby.close();
    else lobby.reset(reason);
  }
  async function connect(code: string, entry: RaidEntry, saved?: RaidResumeTicket) {
    if (state !== 'setup' || room) return;
    if (entry !== 'quick' || saved) showRoom();
    const token = ++attempt;
    resumeTicket = saved;
    lobby.pending(saved ? 'join' : entry);
    try {
      const [arena] = await Promise.all([
        prepareCourse({ background: entry === 'quick' || !!saved }),
        saved ? loadRaidHeroes(raidRoundHeroes(saved.seats)) : undefined,
      ]);
      if (!arena || token !== attempt) return;
      const id = import.meta.env.VITE_PHOTON_APP_ID;
      if (!id) throw new Error('Missing Photon App ID');
      const { RaidRoom } = await import('../../../platform/photon/raid-room.ts');
      if (token !== attempt) return;
      const callbacks: RaidRoomCallbacks = {
        waiting() {
          timeline = undefined;
          audio.music.stop();
          lobby.waiting();
        },
        chat(actor, text, channel, pick) {
          if (match?.result && round) return;
          timeline?.chat(performance.now(), round?.match.tick ?? 0, pick, channel, text);
          if (round) battleChat.append(pick, text, channel, actor === room?.self);
          else lobby.chat(actor, text, channel);
        },
        lobby(seats, self, host, clock) {
          showRoom();
          const now = performance.now();
          if (seats.length > 1) timeline ??= new RaidReplayTimelineRecorder(now);
          timeline?.draft(seats, clock?.actor ?? null, now);
          audio.music.play('draft');
          for (const seat of seats) if (seat.hero) arena.prepareRunner(seat.hero, seat.outfit);
          lobby.room(code, seats, self, host, clock);
        },
        solo(hero, outfit, rageLoadout) {
          room = undefined;
          timeline = undefined;
          chosenHero = hero;
          soloOutfit = outfit;
          soloRageLoadout = rageLoadout;
          void launchSolo();
        },
        prepareRound: (seats) => loadRaidHeroes(raidRoundHeroes(seats)),
        ticket(ticket) {
          resumeTicket = ticket;
          saveRaidResume(ticket);
        },
        reconnecting() {
          reconnecting = true;
          onlineClock?.stop();
          releaseInput();
          hud.setChatAvailable(false);
          battleChat.hide();
          syncCanvasInput();
          hud.showFeedback(t('raid', 'reconnecting'));
        },
        resumeState(actor) {
          if (!round) return;
          return {
            batches: round.history,
            tick: round.match.tick,
            paused: onlinePaused(),
            ...round.inputCursor(actor),
          };
        },
        start(seats, self, _host, resumeState) {
          const now = performance.now();
          const recovering = !!resumeState;
          timeline ??= new RaidReplayTimelineRecorder(now);
          if (!recovering) {
            timeline.draft(seats, null, now);
            timeline.loading(now);
          }
          recorder = new RaidReplayRecorder();
          round = new RaidRound(seats, recorder, aim.confirm);
          if (resumeState) {
            aim.clear();
            for (const batch of resumeState.batches) {
              if (!round.replay(batch)) throw new Error('Invalid raid resume history');
            }
            if (round.match.tick !== resumeState.tick) throw new Error('Incomplete raid resume');
            aim.resumeCursor(resumeState.aimId);
            lobby.close();
          }
          const players = seats.map((seat) => ({
            ...seat,
            slot: round!.slot(seat.actor)!,
            name: room?.playerName(seat.actor),
          }));
          slot = round.slot(self)!;
          match = round.match;
          const roster = matchLoadingRoster(
            match.runners.map((r) => r.hero),
            players,
            slot,
          );
          matchOutfits = roster.map((seat) => seat.outfit?.id);
          onlineRespawning = false;
          reconnecting = false;
          onlineClock = createRaidOnlineClock(room!, round, {
            advanced: (now) => timeline?.battle(now),
            finished: finishMatch,
          });
          if (resumeState) {
            onlineClock.setPaused(resumeState.paused, now);
            onlineClock.membership(resumeState.departed, false, now);
          }
          void prepareCourse({ roster }).then((ready) => {
            if (!ready) return;
            if (match.result) finishMatch();
            else launch();
          });
        },
        intent(sender, data) {
          onlineClock?.enqueue(sender, data);
        },
        frames(data) {
          onlineClock?.receive(data);
        },
        pause: applyMatchPause,
        membership(departed, hostChanged) {
          if (!round || !room || match.result) return;
          onlineClock?.membership(departed, hostChanged, performance.now());
          if (!hostChanged) return;
          updatePauseControls();
          if (state === 'playing' || state === 'countdown') move();
          if (room.host && state === 'playing') hud.showFeedback(t('raid', 'hostTransferred'));
        },
        closed(reason) {
          if (round?.match.result) finishMatch();
          else resetLobby(reason);
        },
      };
      room = new RaidRoom(id, code, entry, callbacks, saved);
    } catch {
      if (token === attempt) resetLobby('connectError');
    }
  }
  window.addEventListener('pagehide', (event) => {
    if (event.persisted && state === 'replay') {
      playback?.pause();
      return;
    }
    onlineClock?.stop();
    if (room && resumeTicket && !round?.match.result) {
      saveRaidResume({
        ...resumeTicket,
        expiresAt: reconnecting ? resumeTicket.expiresAt : Date.now() + RAID_RESUME_WINDOW_MS,
      });
      room.close(true);
      course?.stopRendering(renderFrame);
      if (event.persisted)
        window.addEventListener('pageshow', () => location.reload(), { once: true });
      return;
    }
    if (
      room ||
      offline ||
      tutorial ||
      (state !== 'setup' && match?.training) ||
      state === 'loading' ||
      state === 'replay'
    )
      resetLobby(undefined, location.hash !== '#/ready');
    else attempt++;
  });
  Object.defineProperty(window, '__ROOM_DEMO__', {
    value: Object.freeze({
      snapshot: () => {
        const current = state === 'replay' ? playback?.match : match;
        const viewSlot = state === 'replay' ? (playback?.viewSlot ?? slot) : slot;
        const runner = current?.runners[viewSlot];
        return {
          ready: true,
          started: state !== 'setup' && state !== 'loading',
          paused: state === 'paused' || onlinePaused(),
          settingsOpen: hud.settingsOpen(),
          reconnecting,
          raid: state !== 'setup' &&
            state !== 'loading' &&
            current &&
            runner && {
              tick: current.tick,
              slot: viewSlot,
              online: !!round,
              host: !!room?.host,
              replay: state === 'replay',
              hero: runner.hero,
              ...(current.training && { training: { ...current.training } }),
              health: current.runners.map((r) => r.hp),
              deaths: current.runners.map((r) => r.deaths),
              camera: course?.cameraPosition(),
              damage: [...current.damage],
              position: {
                x: runner.x,
                z: runner.z,
                height: raidRunnerHeight(runner),
              },
              movement: {
                side: runner.side,
                brake: runner.brake,
                yaw: runner.yaw,
                steeringStrength: runner.steeringStrength,
              },
            },
        };
      },
    }),
  });
  bindRaidBattleKeys(canvas, preferences.bindings, {
    get phase() {
      return state === 'playing' || state === 'countdown' || state === 'paused' ? state : undefined;
    },
    get chatOpen() {
      return battleChat.open;
    },
    get inRoom() {
      return !!round;
    },
    get blocked() {
      return onlineInputBlocked();
    },
    pressMove: (action, code) => held(action, true, code),
    releaseMove: (code) => {
      if (pressed.has(code)) held('', false, code);
    },
    jump: (down) => evade(down, 'key'),
    escape() {
      if (state === 'paused') closeSettings();
      else if (aim.activeSkill() === null && tutorial?.controls.pause !== false) openSettings();
    },
    chat: openChat,
    ping: aim.ping,
    cast: aim.cast,
    repeat: aim.repeat,
  });
  window.addEventListener('blur', onInputLost);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (state === 'ending') showResultSheet();
      else onInputLost();
    } else if (round && (state === 'playing' || state === 'countdown')) syncCanvasInput();
  });
  playableViewport.addEventListener('change', () => {
    if (!playableViewport.matches) {
      if (state === 'ending') showResultSheet();
      else onInputLost();
    } else if (round && (state === 'playing' || state === 'countdown')) syncCanvasInput();
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && state === 'ending') showResultSheet();
  });
  function renderCourse(dt: number, subtick: number, waitingSeconds?: number) {
    const course = activeCourse();
    course.render(
      match,
      dt,
      subtick,
      slot,
      matchOutfits,
      waitingSeconds,
      device.get().hitCameraShake,
      round ? null : slot,
    );
    hud.drawCombatNumbers(
      match.healthChanges,
      match.tick + subtick,
      slot,
      match.tickRate,
      course.projectHealthChange,
    );
  }
  const canStepLocalBattle = () => !match.result;
  function stepLocalBattle() {
    const wasOut = match.runners[slot]!.respawn > 0;
    const tutorialStep = tutorial?.current;
    solo.step();
    if (tutorial && tutorial.current !== tutorialStep) {
      syncTutorial(tutorial);
      move();
    }
    if (tutorial?.frozen) {
      aim.clear();
      localTicks.reset();
      return;
    }
    if (wasOut && !match.runners[slot]!.respawn) move();
  }

  function renderFrame() {
    if (state === 'ending') {
      renderEnding(performance.now());
      return;
    }
    if (state !== 'playing' && state !== 'countdown') return;
    if (tutorial?.frozen || reconnecting || onlinePaused()) return;
    const now = performance.now();
    if (device.get().showPerformance) {
      const fps = frameRate.frame(now);
      if (fps !== null) hud.showPerformance(fps, room?.pingMs() ?? null, !!round);
    }
    let elapsed = now - previous;
    previous = now;
    if (state === 'countdown') {
      // The host's first tick can reach a peer before its local countdown expires.
      if (round && match.tick > 0) countdownMs = 0;
      const waiting = Math.min(countdownMs, elapsed);
      countdownMs -= waiting;
      if (countdownMs > 0) {
        audio.count(Math.ceil(countdownMs / 1000));
        hud.showStartCountdown(Math.ceil(countdownMs / 1000));
        renderCourse(Math.min(elapsed / 1000, 0.1), 0, (startDelayMs - countdownMs) / 1000);
        return;
      }
      // Only the part of this frame after the start signal advances the match.
      elapsed -= waiting;
      audio.count(0);
      state = 'playing';
      hud.showStartCountdown(0);
      updatePauseControls();
      if (!round) move();
    }
    const dt = elapsed / 1000;
    const wasRespawning = match.runners[slot]!.respawn > 0;
    const localSubtick = round
      ? 0
      : localTicks.advance(dt * match.tickRate, canStepLocalBattle, stepLocalBattle);
    if (match.result && !tutorial) {
      finishMatch();
      return;
    }
    const respawning = match.runners[slot]!.respawn > 0;
    if (round) {
      if (onlineRespawning && !respawning) move();
      onlineRespawning = respawning;
    }
    const lostAim = aim.clearInterrupted();
    // The network owns whole ticks. Sample only the fraction before its next tick.
    const subtick = onlineClock?.subtick(now) ?? localSubtick;
    renderCourse(tutorial?.frozen ? 0 : Math.min(dt, 0.1), subtick);
    audio.update(match, slot);
    const call = activeTeamCall(match, match.runners[slot]!.team);
    if (
      call !== lastHudCall ||
      Math.floor(match.tick / 3) !== Math.floor(lastHudTick / 3) ||
      wasRespawning !== respawning ||
      lostAim
    ) {
      hud.update(match, aim.keyboardSkill, slot);
    } else if (match.tick !== lastHudTick)
      hud.updateCombatControls(match.runners[slot]!, aim.keyboardSkill);
    lastHudTick = match.tick;
    lastHudCall = call;
    if (!onlineInputBlocked()) aim.refresh();
  }
  function failReplay() {
    playback?.dispose();
    playback = undefined;
    closeLoadingScreen();
    hud.reset();
    state = 'replay';
    replayError?.remove();
    replayError = showReplayError();
  }
  async function enterReplay(entry: string | RaidReplaySource) {
    const token = ++attempt;
    state = 'loading';
    try {
      const replay = typeof entry === 'string' ? await loadRaidReplay(entry) : entry;
      if (token !== attempt) return;
      if (!replay) {
        failReplay();
        return;
      }
      const { tape, outfits } = replay;
      const [{ createRaidReplayPlayer }, { createRaidPlayback }] = await Promise.all([
        import('#game/raid/replay/raid-replay-player.ts'),
        import('../replay/raid-replay-playback.ts'),
      ]);
      const player = await createRaidReplayPlayer(tape);
      if (token !== attempt) return;
      slot = replay.slot;
      const roster = matchLoadingRoster(
        tape.heroes,
        tape.humanSlots.map((slot) => ({
          slot,
          actor: slot + 1,
          outfit: outfits[slot],
        })),
        slot,
      );
      const arena = await prepareCourse({ roster, replay: true });
      if (!arena || token !== attempt) return;
      state = 'replay';
      canvas.inert = true;
      playback = createRaidPlayback(player, replay, arena, hud, audio, failReplay);
      playback.start();
    } catch {
      if (token === attempt) failReplay();
    }
  }
  return {
    get matchmaking() {
      return lobby.matchmaking;
    },
    enter: lobby.open,
    enterReplay,
    resume: (ticket: RaidResumeTicket) =>
      void connect(ticket.room, ticket.quick ? 'quick' : 'join', ticket),
    exit: () => resetLobby(undefined, true),
  };
}
