import { canPressJump } from '../../../game/raid/movement/air-movement.ts';
import { raidMovementInput } from '../../../game/raid/movement/raid-movement-input.ts';
import { RaidRound } from '../../../game/raid/session/raid-round.ts';
import { activeTeamCall, type RaidView } from '../../../game/raid/raid-view.ts';
import { raidSkill } from '../../../game/raid/heroes/hero-catalog.ts';
import type { RaidEntry, RaidRoom, RoomError } from '../../../platform/photon/raid-room.ts';
import { createRaidLobby } from '../lobby/raid-lobby.ts';
import { raidText } from '../../../content/locales/run-and-raid.ts';
import {
  RaidMatch,
  RAID_HZ,
  canUseRaidSkill,
  raidRunnerAimKind,
  raidRunnerHeight,
  type RaidHero,
  type Skill,
  type RaidTarget,
} from '../../../game/raid/raid-match.ts';
import { practiceRoster } from '../../../game/raid/session/raid-draft.ts';
import { RaidTutorial } from '../../../game/raid/tutorial/raid-tutorial.ts';
import { RAID_TUTORIAL_MATCH } from '../../../content/raid/battle/tutorial-match.ts';
import type { RaidBattleLoadout } from '../../../content/raid/draft/draft-loadout.ts';
import { RAID_SHORTCUTS, RAID_TOUCH } from '../../../content/raid/battle/controls.ts';
import {
  resultBannerMs,
  startDelayMs,
  wreckAfterBannerMs,
} from '../../../content/raid/session/match-format.ts';
import type { RaidCommandName } from '../../../game/raid/session/raid-feature.ts';
import { RaidSimulation } from '../../../game/raid/session/raid-simulation.ts';
import {
  RaidReplayPlayer,
  RaidReplayRecorder,
  type RaidReplaySource,
} from '../../../game/raid/replay/raid-replay.ts';
import { loadRaidReplay, saveRaidRecord } from '../../../platform/browser/storage/raid-history.ts';
import { createRaidPlayback } from '../replay/raid-replay-playback.ts';
import { showReplayError } from '../replay/raid-replay-controls.ts';
import type { openRaidCourse } from '../../../platform/babylon/raid/raid-course.ts';
import { devicePreferences as device } from '../../../platform/browser/device/preferences.ts';
import { RenderFps } from '../../../platform/browser/performance/render-fps.ts';
import { createRaidAudio } from '../../../platform/browser/audio/raid-audio.ts';
import { createRaidHud } from './raid-hud.ts';
import {
  missedAimTarget,
  type AimPoint,
  type RaidAimFeedback,
  type RaidAimInput,
} from '../aim/raid-aim-pad.ts';
import { playableViewport } from '../../launch/viewport-limit.ts';
import { closeLoadingScreen, showArenaLoading } from '../loading/loading-screen.ts';
import { matchLoadingRoster, type MatchLoadingRoster } from '../loading/match-loading-roster.ts';
import { createRaidBattleChat } from '../chat/raid-battle-chat.ts';
import { RaidReplayTimelineRecorder } from '../../../game/raid/replay/raid-replay-timeline.ts';

export function prepareRaid(showStartupError: (error: unknown) => void) {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
  let course: Awaited<ReturnType<typeof openRaidCourse>>;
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
  canvas.setAttribute('aria-label', raidText('canvas'));
  let match: RaidMatch, solo: RaidSimulation | RaidTutorial;
  let tutorial: RaidTutorial | undefined;
  let recorder: RaidReplayRecorder | undefined;
  let timeline: RaidReplayTimelineRecorder | undefined;
  let playback: ReturnType<typeof createRaidPlayback> | undefined;
  let replayError: HTMLElement | undefined;
  let slot = 0;
  let room: RaidRoom | undefined;
  let round: RaidRound | undefined;
  let attempt = 0;
  let timer: number | undefined;
  let onlineStart = 0;
  let lastFrameAt = 0;
  let onlinePaused = false;
  let onlineRespawning = false;
  let state:
    'setup' | 'loading' | 'countdown' | 'playing' | 'paused' | 'ending' | 'finished' | 'replay' =
    'setup';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let endingStartedAt = 0;
  let countdownMs = 0;
  let lastHudCall: RaidView['calls'][number] = null;
  let aiming: Skill | null = null;
  let interruptsAtAimStart = 0;
  let aimId = 0;
  let onlineAimSent = false;
  let aimPointer: number | null = null;
  let carry = 0,
    previous = 0,
    lastHudTick = -1;
  const pressed = new Map<string, string>();
  let keyboardAimPoint: AimPoint | null = null;
  let padSide = 0,
    padBrake = 0;
  const onlineInputBlocked = () =>
    !!round &&
    (onlinePaused ||
      hud.settingsOpen() ||
      battleChat.open ||
      document.hidden ||
      !playableViewport.matches);
  const order = (action: RaidCommandName, payload?: unknown) =>
    !onlineInputBlocked() &&
    (room ? room.order(action, payload) : solo.dispatch(slot, action, payload));
  function steering() {
    const actions = [...pressed.values()];
    const side = padSide + Number(actions.includes('right')) - Number(actions.includes('left'));
    const brake = actions.includes('walk') ? 1 : padBrake;
    return raidMovementInput(Math.max(-1, Math.min(1, side)), brake, true);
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
  function armedSkill(): Skill | null {
    return aiming ?? hud.aimPad.skill;
  }
  function beginAim(skill: Skill): boolean {
    if (state !== 'playing' || armedSkill() !== null || onlineInputBlocked()) return false;
    if (tutorial && tutorial.controls.skill !== 'all' && tutorial.controls.skill !== skill)
      return false;
    const runner = match.runners[slot]!;
    if (!canUseRaidSkill(runner, skill)) return false;
    interruptsAtAimStart = runner.castInterruptions;
    aimId++;
    onlineAimSent = false;
    return true;
  }
  function clearAim() {
    aiming = null;
    aimPointer = null;
    onlineAimSent = false;
    hud.aimPad.close();
    course.showAim(null);
  }
  function clearInterruptedAim() {
    if (armedSkill() === null || match.runners[slot]!.castInterruptions === interruptsAtAimStart)
      return false;
    clearAim();
    return true;
  }
  function cast(skill: Skill) {
    if (!beginAim(skill)) return;
    const r = match.runners[slot]!;
    const kind = raidRunnerAimKind(r, skill);
    if (kind !== 'pulse') {
      aiming = skill;
    } else {
      order('cast', { skill });
    }
    hud.update(match, aiming, slot);
    if (aiming !== null) refreshKeyboardAim();
  }
  function keyboardPing() {
    if (state !== 'playing' || match.training || armedSkill() !== null || onlineInputBlocked())
      return;
    if (tutorial && tutorial.controls.skill !== 'all') return;
    if (keyboardAimPoint && canvas.matches(':hover')) {
      const { target } = course.pickTarget(
        keyboardAimPoint,
        'enemies',
        RAID_TOUCH.targetRadiusPx,
        (id) => match.canSeeTarget(slot, id),
      );
      if (target !== undefined) {
        order('call', target);
        return;
      }
    }
    hud.togglePingMenu();
  }
  function repeatCast(skill: Skill) {
    if (state !== 'playing' || armedSkill() !== null || onlineInputBlocked()) return;
    if (tutorial && tutorial.controls.skill !== 'all') return;
    if (raidRunnerAimKind(match.runners[slot]!, skill) === 'pulse') return;
    const preview = match.previewRepeat(slot, skill);
    if (preview?.status === 'ready') order('cast', { skill, repeat: true });
    else hud.showFeedback(raidText(preview ? 'repeatUnavailable' : 'repeatMissing'));
    hud.update(match, null, slot);
  }
  const jetInputs = new Set<'key' | 'pad'>();
  function evade(down?: boolean, source: 'key' | 'pad' = 'pad') {
    if (down === false) {
      if (jetInputs.delete(source) && !jetInputs.size && state === 'playing') order('jump', false);
      return;
    }
    if (state !== 'playing' || armedSkill() !== null || onlineInputBlocked()) return;
    if (tutorial && tutorial.current !== 'match') {
      if (tutorial.controls.jump && order('jump')) {
        previous = performance.now();
        carry = 0;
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
    hud.setMatchPause(onlinePaused, state === 'playing' && !!room?.canPause);
  }
  function enterCourse() {
    if (!onlinePaused) {
      audio.unlock();
      audio.music.play('battle');
    }
    state = countdownMs > 0 ? 'countdown' : 'playing';
    hud.play(Math.ceil(countdownMs / 1000));
    hud.setChatAvailable(!!round);
    updatePauseControls();
    syncCanvasInput(true);
    course.startRendering(renderFrame);
  }
  function resume() {
    if (!round && !playableViewport.matches) return;
    if (state === 'paused') audio.skipPast(match);
    clearInterruptedAim();
    previous = performance.now();
    if (round) countdownMs = match.tick > 0 ? 0 : Math.max(0, onlineStart - previous);
    frameRate.reset();
    enterCourse();
    hud.update(match, aiming, slot);
    if (device.get().showPerformance) hud.showPerformance(null, room?.pingMs() ?? null, !!round);
    else hud.hidePerformance();
  }
  function releaseInput() {
    const jet = jetInputs.size > 0;
    const moving = pressed.size > 0 || padSide !== 0 || padBrake !== 0;
    jetInputs.clear();
    pressed.clear();
    padSide = 0;
    padBrake = 0;
    aimPointer = null;
    course.showAim(null);
    if (round) {
      // Send neutral intent even when the local document cannot accept gameplay input.
      if (!onlinePaused) {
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
    course.stopRendering(renderFrame);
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
    if (!round || match.result || paused === onlinePaused) return;
    onlinePaused = paused;
    if (paused) {
      if (room?.host) round.releaseControls();
      releaseInput();
      audio.suspend();
    } else {
      const now = performance.now();
      // Start the host clock from the frozen tick. Paused time never creates simulation debt.
      onlineStart = now - (match.tick * 1000) / RAID_HZ;
      lastFrameAt = previous = now;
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
        hud.update(match, aiming, slot);
      }
    }
  }
  function toggleMatchPause() {
    if (state !== 'playing' || match.result) return;
    const paused = !onlinePaused;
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
    hud.setChatAvailable(false);
    battleChat.reset();
    audio.music.stop();
    saveFinishedMatch();
    clearInterval(timer);
    jetInputs.clear();
    pressed.clear();
    padSide = 0;
    padBrake = 0;
    clearAim();
    keyboardAimPoint = null;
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
    course.stopRendering(renderFrame);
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
    const elapsedTicks = (elapsedMs * RAID_HZ) / 1000;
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
      course.projectHealthChange,
    );
    hud.updateEnding(match, slot, elapsedTicks);
    previous = now;
  }
  // Prepare the arena before joining Photon so renderer startup cannot delay an online round.
  let preparing: Promise<void> | undefined;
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
    if (course && !roster && !trainingHero) return true;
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
      if (!course)
        await (preparing ??= loadCourse().finally(() => {
          preparing = undefined;
        }));
      if (token !== attempt) return false;
      if (trainingHero) await course.prepareRunner(trainingHero);
      if (roster) {
        const models = Promise.all(
          roster.map(async (seat) => {
            const available = await course.prepareRunner(seat.hero, seat.outfit?.id);
            modelPrepared?.(seat.slot, available);
          }),
        );
        // Preserve time for steering during the authoritative countdown on a slow guest.
        const prepared = round
          ? Promise.race([
              models,
              new Promise<void>((resolve) => {
                cutoff = window.setTimeout(
                  resolve,
                  Math.max(0, onlineStart - performance.now() - 1000),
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
      return token === attempt && state === 'loading';
    } catch (error) {
      if (token === attempt) {
        if (replay) failReplay();
        else {
          resetLobby();
          showStartupError(error);
        }
      }
      return false;
    } finally {
      window.clearTimeout(cutoff);
      if (token === attempt && state === 'loading') {
        if (!background) closeLoadingScreen();
        state = 'setup';
      }
    }
  }
  async function loadCourse() {
    const { openRaidCourse } = await import('../../../platform/babylon/raid/raid-course.ts');
    course = await openRaidCourse(canvas, preferences.fpsLimit, () => {
      keyboardAimPoint = null;
      aimPointer = null;
      hud.aimPad.releaseContact();
    });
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
    match = new RaidMatch(roster, course.viewAspect, [soloRageLoadout ?? {}]);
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
      course.stopRendering(renderFrame);
      clearAim();
      audio.suspend();
      hud.reset();
    }
    if (!(await prepareCourse({ trainingHero: hero }))) return;
    slot = 0;
    matchOutfits = [];
    recorder = undefined;
    keyboardAimPoint = null;
    jetInputs.clear();
    solo = new RaidSimulation(RaidMatch.trainingGround(hero, course.viewAspect), new Set([slot]));
    match = solo.match;
    launch();
  }
  async function launchTutorial() {
    if (room || state !== 'setup' || !playableViewport.matches) return;
    attempt++;
    lobby.close();
    const roster = matchLoadingRoster(RAID_TUTORIAL_MATCH.roster, [{ slot: 0, actor: 1 }], 0);
    if (!(await prepareCourse({ roster }))) return;
    slot = 0;
    matchOutfits = [];
    recorder = undefined;
    solo = tutorial = new RaidTutorial(course.viewAspect);
    syncTutorial(tutorial);
    launch();
  }
  function syncTutorial(lesson: RaidTutorial) {
    const newMatch = match !== lesson.match;
    if (newMatch || !lesson.controls.move) {
      pressed.clear();
      padSide = padBrake = 0;
    }
    if (newMatch) {
      clearAim();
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
    padSide = 0;
    padBrake = 0;
    aiming = null;
    carry = 0;
    course.showAim(null);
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
  const { left, right, back, jump } = preferences.bindings;
  function refreshKeyboardAim() {
    const pointer = keyboardAimPoint ?? {
      clientX: canvas.clientWidth / 2,
      clientY: canvas.clientHeight / 2,
    };
    if (aiming === null) return;
    hud.showSkillAim(previewSkill(aiming, pointer));
  }
  function pickSkill(skill: Skill, event: RaidAimInput): RaidAimFeedback {
    const runner = match.runners[slot]!;
    const kind = raidRunnerAimKind(runner, skill);
    if ('dx' in event) {
      return match.previewSkill(slot, skill, { x: runner.x + event.dx, z: runner.z + event.dz });
    }
    const rule = raidSkill(runner.hero, skill);
    if (kind === 'direction' && rule.attack.kind !== 'projectile')
      return match.previewSkill(slot, skill, course.directionPoint(event));
    if (kind === 'field' || kind === 'leap' || kind === 'direction') {
      const { point, limitedCursor } = course.placement(
        event,
        runner,
        match.skillRange(slot, skill).range,
      );
      const aim = match.previewSkill(slot, skill, point);
      return kind === 'direction' ? aim : { ...aim, limitedCursor };
    }
    if (kind === 'pulse') return match.previewSkill(slot, skill, null);
    const eligible = (id: RaidTarget) =>
      match.previewSkill(slot, skill, null, id).status === 'ready';
    const side =
      kind === 'ward' ? 'allies' : rule.kind === 'target' && rule.allowAlly ? 'either' : 'enemies';
    const hit = course.pickTarget(event, side, RAID_TOUCH.targetRadiusPx, eligible);
    return match.previewSkill(slot, skill, hit.point, hit.target);
  }
  function drop(skill: Skill, event: RaidAimInput): boolean {
    if (state !== 'playing' || armedSkill() !== skill || onlineInputBlocked()) return false;
    if (clearInterruptedAim()) {
      hud.update(match, null, slot);
      return false;
    }
    const hit = pickSkill(skill, event);
    if (hit.status !== 'ready') {
      if (missedAimTarget(hit)) {
        clearAim();
        hud.update(match, null, slot);
      }
      return false;
    }
    const payload =
      hit.kind === 'direction' && hit.point
        ? { skill, dx: hit.point.x - hit.origin.x, dz: hit.point.z - hit.origin.z }
        : hit.kind === 'field' || hit.kind === 'leap'
          ? { skill, ...hit.point }
          : hit.kind === 'pulse'
            ? { skill }
            : hit.kind === 'ward'
              ? { skill, ally: hit.target }
              : { skill, target: hit.target };
    if (room) {
      if (room.order('cast', payload, aimId, interruptsAtAimStart)) onlineAimSent = true;
      return false; // Keep aiming until the host accepts this cast.
    }
    if (!solo.dispatch(slot, 'cast', payload)) return false;
    clearAim();
    hud.update(match, null, slot);
    return true;
  }
  function previewSkill(skill: Skill, event: RaidAimInput) {
    const aim = pickSkill(skill, event);
    course.showAim(aim);
    return {
      ...aim,
      targetName:
        typeof aim.target === 'number'
          ? aim.target === match.training?.dummySlot
            ? ('trainingDummy' as const)
            : match.runners[aim.target]!.hero
          : aim.target,
    };
  }
  const hud = createRaidHud(
    {
      steer(side, brake) {
        if (
          (state !== 'playing' && state !== 'countdown') ||
          tutorial?.controls.move === false ||
          onlineInputBlocked()
        )
          return;
        if (padSide === side && padBrake === brake) return;
        padSide = side;
        padBrake = brake;
        move();
      },
      clearPreview: () => course.showAim(null),
      beginPadAim: beginAim,
      preview: previewSkill,
      aimSensitivity: () => device.get().sensitivity,
      jump: evade,
      repeatCast,
      ping(intent) {
        if (state === 'playing' && aiming === null && hud.aimPad.skill === null)
          order('call', intent);
      },
      drop,
      skill: cast,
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
      setHudPreference: (key, value) => device.set({ ...device.get(), [key]: value }),
    },
    canvas,
    preferences,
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
  const lobby = createRaidLobby(document.querySelector<HTMLElement>('#menu-actions')!, {
    connect: (code, entry) => void connect(code, entry),
    training: () => void launchTraining(chosenHero),
    tutorial: () => void launchTutorial(),
    cancelMatch() {
      resetLobby(undefined, true);
      location.hash = '/home';
    },
    practice() {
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
    clearInterval(timer);
    room?.close();
    room = undefined;
    round = undefined;
    onlinePaused = false;
    state = 'setup';
    slot = 0;
    aiming = null;
    pressed.clear();
    hud.reset();
    hud.setChatAvailable(false);
    battleChat.reset();
    course?.stopRendering(renderFrame);
    course?.showAim(null);
    offline = false;
    offlinePick = null;
    soloBots = [];
    canvas.inert = true;
    document.getElementById('overlay')!.hidden = false;
    if (exiting) lobby.close();
    else lobby.reset(reason);
  }
  async function connect(code: string, entry: RaidEntry) {
    if (state !== 'setup' || room) return;
    const token = ++attempt;
    lobby.pending(entry);
    if (!(await prepareCourse({ background: entry === 'quick' })) || token !== attempt) return;
    try {
      const id = import.meta.env.VITE_PHOTON_APP_ID;
      if (!id) throw new Error('Missing Photon App ID');
      const { RaidRoom } = await import('../../../platform/photon/raid-room.ts');
      if (token !== attempt) return;
      room = new RaidRoom(id, code, entry, {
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
          const now = performance.now();
          if (seats.length > 1) timeline ??= new RaidReplayTimelineRecorder(now);
          timeline?.draft(seats, clock?.actor ?? null, now);
          audio.music.play('draft');
          for (const seat of seats) if (seat.hero) course.prepareRunner(seat.hero, seat.outfit);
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
        start(seats, self) {
          const now = performance.now();
          timeline ??= new RaidReplayTimelineRecorder(now);
          timeline.draft(seats, null, now);
          timeline.loading(now);
          recorder = new RaidReplayRecorder();
          round = new RaidRound(seats, recorder, (caster, skill, repeat) => {
            if (caster === slot && onlineAimSent && !repeat && armedSkill() === skill) {
              clearAim();
              if (state === 'playing') hud.update(match, null, slot);
            }
          });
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
          onlineStart = performance.now() + startDelayMs;
          lastFrameAt = onlineStart;
          onlinePaused = false;
          onlineRespawning = false;
          void prepareCourse({ roster }).then((ready) => {
            if (ready) launch();
          });
          // Keep the authoritative clock independent of rendering, focus and local menus.
          timer = window.setInterval(() => {
            if (!room || !round || onlinePaused) return;
            const now = performance.now();
            if (!room.host) {
              if (now - lastFrameAt > 20000) room.fail('connectError');
              return;
            }
            const due = Math.floor(((now - onlineStart) * RAID_HZ) / 1000) - match.tick;
            let ticks = Math.min(due, RAID_HZ * 2);
            if (ticks > 0) timeline?.battle(now);
            while (ticks > 0 && !match.result) {
              const n = Math.min(6, ticks);
              room.frames(round.advance(n));
              ticks -= n;
            }
            lastFrameAt = onlineStart + (match.tick * 1000) / RAID_HZ;
            if (match.result) finishMatch();
          }, 1000 / RAID_HZ);
        },
        intent(sender, data) {
          if (round && !round.match.result && !onlinePaused)
            round.enqueue(sender, data, performance.now() < onlineStart);
        },
        frames(data) {
          lastFrameAt = performance.now();
          if (!round?.replay(data)) room?.fail('syncError');
          else {
            timeline?.battle(lastFrameAt);
            if (match.result) finishMatch();
          }
        },
        pause: applyMatchPause,
        membership(departed, hostChanged) {
          if (!round || !room || match.result) return;
          if (room.host) round.releaseControls(onlinePaused ? undefined : departed);
          if (!hostChanged) return;
          const now = performance.now();
          lastFrameAt = now;
          // The new host already replayed the old host's frames up to this tick.
          if (room.host)
            onlineStart = match.tick
              ? now - (match.tick * 1000) / RAID_HZ
              : Math.max(onlineStart, now);
          updatePauseControls();
          if (state === 'playing' || state === 'countdown') move();
          if (room.host && state === 'playing') hud.showFeedback(raidText('hostTransferred'));
        },
        closed(reason) {
          if (round?.match.result) finishMatch();
          else resetLobby(reason);
        },
      });
    } catch {
      if (token === attempt) resetLobby('connectError');
    }
  }
  window.addEventListener('pagehide', (event) => {
    if (event.persisted && state === 'replay') {
      playback?.pause();
      return;
    }
    clearInterval(timer);
    if (
      room ||
      offline ||
      tutorial ||
      (state !== 'setup' && match?.training) ||
      state === 'loading' ||
      state === 'replay'
    )
      resetLobby();
    else attempt++;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    keyboardAimPoint = { clientX: e.clientX, clientY: e.clientY };
    if (state === 'playing' && aiming !== null) refreshKeyboardAim();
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
          paused: state === 'paused' || onlinePaused,
          settingsOpen: hud.settingsOpen(),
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
              camera: course.cameraPosition(),
              damage: [...current.damage],
              position: {
                x: runner.x,
                z: runner.z,
                height: raidRunnerHeight(runner),
              },
              movement: { side: runner.side, brake: runner.brake },
            },
        };
      },
    }),
  });
  const releaseCanvasContact = (event: PointerEvent) => {
    if (event.pointerId === aimPointer) aimPointer = null;
  };
  canvas.addEventListener('pointercancel', releaseCanvasContact);
  canvas.addEventListener('lostpointercapture', releaseCanvasContact);
  canvas.addEventListener('pointerup', (e) => {
    if (aimPointer !== e.pointerId) return;
    aimPointer = null;
    if (state !== 'playing' || aiming === null) return;
    drop(aiming, e);
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (
      state !== 'playing' ||
      aiming === null ||
      aimPointer !== null ||
      e.defaultPrevented ||
      hud.aimPad.skill !== null ||
      e.button !== 0
    )
      return;
    aimPointer = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
  });
  const moves = new Map([
    [left, 'left'],
    [right, 'right'],
    [back, 'walk'],
  ]);
  window.addEventListener('keydown', (e) => {
    if (
      state !== 'playing' &&
      state !== 'countdown' &&
      !(state === 'paused' && e.code === 'Escape')
    )
      return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (battleChat.open) return;
    if (e.code === 'Enter' && round && (e.target === canvas || e.target === document.body)) {
      e.preventDefault();
      if (!e.repeat) openChat();
      return;
    }
    if (e.code !== 'Escape' && onlineInputBlocked()) return;
    const action = moves.get(e.code);
    if (state === 'countdown' && !action && e.code !== 'Escape') return;
    const skillSlot = RAID_SHORTCUTS.skills.findIndex((code) => code === e.code);
    if (
      !action &&
      e.code !== jump &&
      e.code !== RAID_SHORTCUTS.ping &&
      e.code !== 'Escape' &&
      skillSlot < 0
    )
      return;
    e.preventDefault();
    if (e.repeat) return;
    if (action) held(action, true, e.code);
    else if (e.code === 'Escape') {
      if (state === 'paused') closeSettings();
      else if (armedSkill() === null && tutorial?.controls.pause !== false) openSettings();
    } else if (e.code === jump) evade(true, 'key');
    else if (e.code === RAID_SHORTCUTS.ping) keyboardPing();
    else if (e.getModifierState(RAID_SHORTCUTS.repeatModifier)) repeatCast(skillSlot as Skill);
    else cast(skillSlot as Skill);
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === jump) evade(false, 'key');
    if (pressed.has(e.code)) held('', false, e.code);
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
      course.projectHealthChange,
    );
  }
  function renderFrame() {
    if (state === 'ending') {
      renderEnding(performance.now());
      return;
    }
    if (state !== 'playing' && state !== 'countdown') return;
    if (tutorial?.frozen || onlinePaused) return;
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
    // Catch up the match clock in fixed ticks, even if a foreground frame takes longer to render.
    if (!round) carry += dt * RAID_HZ;
    const wasRespawning = match.runners[slot]!.respawn > 0;
    while (!round && carry >= 1 && !match.result) {
      const wasOut = match.runners[slot]!.respawn > 0;
      const tutorialStep = tutorial?.current;
      solo.step();
      carry--;
      if (tutorial && tutorial.current !== tutorialStep) {
        syncTutorial(tutorial);
        move();
      }
      if (tutorial?.frozen) {
        clearAim();
        carry = 0;
        break;
      }
      if (wasOut && !match.runners[slot]!.respawn) move();
    }
    if (match.result && !tutorial) {
      finishMatch();
      return;
    }
    const respawning = match.runners[slot]!.respawn > 0;
    if (round) {
      if (onlineRespawning && !respawning) move();
      onlineRespawning = respawning;
    }
    const lostAim = clearInterruptedAim();
    // The network owns whole ticks. Sample only the fraction before its next tick.
    const subtick = round
      ? Math.min(1, Math.max(0, ((now - lastFrameAt) * RAID_HZ) / 1000))
      : carry;
    renderCourse(tutorial?.frozen ? 0 : Math.min(dt, 0.1), subtick);
    audio.update(match, slot);
    const call = activeTeamCall(match, match.runners[slot]!.team);
    if (
      call !== lastHudCall ||
      Math.floor(match.tick / 3) !== Math.floor(lastHudTick / 3) ||
      wasRespawning !== respawning ||
      lostAim
    ) {
      hud.update(match, aiming, slot);
    } else if (match.tick !== lastHudTick)
      hud.updateCombatControls(match.runners[slot]!, match.tick, aiming);
    lastHudTick = match.tick;
    lastHudCall = call;
    if (!onlineInputBlocked()) {
      if (aiming !== null) refreshKeyboardAim();
      else hud.aimPad.refresh();
    }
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
      const player = new RaidReplayPlayer(tape);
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
      if (!(await prepareCourse({ roster, replay: true })) || token !== attempt) return;
      state = 'replay';
      match = player.match;
      canvas.inert = true;
      playback = createRaidPlayback(player, replay, course, hud, audio, failReplay);
      playback.start();
    } catch {
      if (token === attempt) failReplay();
    }
  }
  return { enter: lobby.open, enterReplay, exit: () => resetLobby(undefined, true) };
}
