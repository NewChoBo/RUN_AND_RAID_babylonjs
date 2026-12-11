import {
  resultBannerMs,
  startDelayMs,
  wreckAfterBannerMs,
} from '#content/raid/session/match-format.ts';
import { activeTeamCall, type RaidView } from '#game/raid/raid-view.ts';
import type { RaidTutorial } from '#game/raid/tutorial/raid-tutorial.ts';
import { FrameTickClock } from '#game/session/frame-tick-clock.ts';
import { millisecondsToTicks } from '#game/session/tick-time.ts';
import { devicePreferences as device } from '../../../platform/browser/device/preferences.ts';
import { RenderFps } from '../../../platform/browser/performance/render-fps.ts';
import { saveRaidRecord } from '../../../platform/browser/storage/raid/raid-history.ts';
import { clearRaidResume } from '../../../platform/browser/storage/raid/raid-resume.ts';
import { countPlay } from '../../../platform/browser/stats/play-stats.ts';
import { playableViewport } from '../../launch/viewport-limit.ts';
import { closeLoadingScreen } from '../loading/loading-screen.ts';
import type { RaidBattleScreen } from './raid-battle-screen.ts';
import type { RaidBattle } from './raid-battle-state.ts';

interface FrameActions {
  syncCanvasInput(focus?: boolean): void;
  onlineInputBlocked(): boolean;
  syncTutorial(lesson: RaidTutorial): void;
  closePicker(): void;
  resetChat(): void;
}

export function createRaidBattleFrames(
  battle: RaidBattle,
  { canvas, courseLoader, hud, audio, aim, input }: RaidBattleScreen,
  reducedMotion: MediaQueryList,
  { syncCanvasInput, onlineInputBlocked, syncTutorial, closePicker, resetChat }: FrameActions,
) {
  const frameRate = new RenderFps();
  let onlineRespawning = false;
  let endingStartedAt = 0;
  let countdownMs = 0;
  let lastHudCall: RaidView['calls'][number] = null;
  const clock = new FrameTickClock();
  let endingPrevious = 0,
    lastHudTick = -1;

  function updatePauseControls() {
    hud.setMatchPause(battle.paused, battle.phase === 'playing' && !!battle.room?.canPause);
  }
  function enterCourse() {
    if (!battle.paused) {
      audio.unlock();
      audio.music.play('battle');
    }
    battle.phase = countdownMs > 0 ? 'countdown' : 'playing';
    hud.play(Math.ceil(countdownMs / 1000));
    hud.setChatAvailable(!!battle.round);
    updatePauseControls();
    syncCanvasInput(true);
    courseLoader.require().startRendering(renderFrame);
  }
  function resume() {
    if (!battle.round && !playableViewport.matches) return;
    if (battle.phase === 'paused') audio.skipPast(battle.match);
    aim.clearInterrupted();
    const now = performance.now();
    clock.restart(now);
    if (battle.clock)
      countdownMs = battle.match.tick > 0 ? 0 : Math.max(0, battle.clock.startsAt - now);
    frameRate.reset();
    enterCourse();
    hud.update(battle.match, aim.keyboardSkill, battle.slot);
    if (device.get().showPerformance)
      hud.showPerformance(null, battle.room?.pingMs() ?? null, !!battle.round);
    else hud.hidePerformance();
  }
  function openSettings() {
    if (battle.phase !== 'playing' && battle.phase !== 'countdown') return;
    input.release();
    if (battle.round) {
      hud.showSettings(true);
      syncCanvasInput();
      return;
    }
    if (battle.phase === 'countdown')
      countdownMs = Math.max(0, countdownMs - clock.sincePrevious(performance.now()));
    battle.phase = 'paused';
    audio.suspend();
    courseLoader.require().stopRendering(renderFrame);
    hud.hidePerformance();
    hud.showSettings(false);
    canvas.inert = true;
  }
  function applyMatchPause(paused: boolean) {
    const now = performance.now();
    if (!battle.clock?.setPaused(paused, now)) return;
    if (paused) {
      input.release();
      audio.suspend();
    } else {
      clock.restart(now);
      frameRate.reset();
      if (battle.phase === 'playing' || battle.phase === 'countdown') {
        audio.unlock();
        audio.music.play('battle');
      }
    }
    updatePauseControls();
    if (battle.phase === 'playing' || battle.phase === 'countdown') {
      syncCanvasInput();
      if (paused && battle.phase === 'playing') {
        renderCourse(0, 0);
        hud.update(battle.match, aim.keyboardSkill, battle.slot);
      }
    }
  }
  function finishMatch() {
    if (battle.phase === 'ending' || battle.phase === 'finished' || !battle.match.result) return;
    const inBattle = battle.phase === 'playing' || battle.phase === 'countdown';
    if (battle.phase === 'loading') {
      closeLoadingScreen();
      document.getElementById('overlay')!.hidden = true;
    }
    battle.phase = 'ending';
    battle.room?.complete();
    if (battle.resumeTicket) clearRaidResume(battle.resumeTicket);
    battle.resumeTicket = undefined;
    hud.setChatAvailable(false);
    resetChat();
    audio.music.stop();
    saveFinishedMatch();
    battle.clock?.stop();
    input.clearJets();
    input.clearMovement();
    aim.clear();
    aim.forgetCursor();
    canvas.inert = true;
    if (inBattle && !document.hidden) audio.update(battle.match, battle.slot);
    if (!inBattle || document.hidden || reducedMotion.matches || !playableViewport.matches) {
      showResultSheet();
      return;
    }
    endingPrevious = endingStartedAt = performance.now();
    hud.showEnding(battle.match, battle.slot, !!battle.round, battle.outfits, showResultSheet);
    renderEnding(endingStartedAt);
  }
  function saveFinishedMatch() {
    if (!battle.recorder) return;
    const final = battle.match,
      token = battle.attempt;
    const tape = battle.recorder.finish(final);
    const recordedTimeline = battle.timeline?.finish();
    if (tape && recordedTimeline) tape.timeline = recordedTimeline;
    battle.recorder = undefined;
    battle.timeline = undefined;
    void saveRaidRecord(
      final,
      battle.slot,
      battle.round ? 'online' : 'practice',
      battle.outfits,
      tape,
    )
      .then((record) => {
        if (token === battle.attempt && battle.match === final) hud.setRecord(record);
      })
      .catch(() => {
        if (token === battle.attempt && battle.match === final) hud.setRecord(null);
      });
  }
  function showResultSheet() {
    if (battle.phase !== 'ending') return;
    battle.phase = 'finished';
    courseLoader.require().stopRendering(renderFrame);
    hud.showResult(battle.match, battle.slot, !!battle.round, battle.outfits);
  }
  function renderEnding(now: number) {
    const elapsedMs = now - endingStartedAt;
    const durationMs =
      resultBannerMs + (battle.match.result?.reason === 'destruction' ? wreckAfterBannerMs : 0);
    if (elapsedMs >= durationMs) {
      showResultSheet();
      return;
    }
    if (elapsedMs >= resultBannerMs && endingPrevious - endingStartedAt < resultBannerMs)
      hud.hideEndingBanner();
    const elapsedTicks = millisecondsToTicks(elapsedMs, battle.match.tickRate);
    const course = courseLoader.require();
    course.renderEnding(
      battle.match,
      elapsedTicks,
      Math.min((now - endingPrevious) / 1000, 0.1),
      battle.slot,
      battle.outfits,
      battle.round ? null : battle.slot,
    );
    hud.drawCombatNumbers(
      battle.match.healthChanges,
      battle.match.tick + elapsedTicks,
      battle.slot,
      battle.match.tickRate,
      course.projectHealthChange,
    );
    hud.updateEnding(battle.match, battle.slot, elapsedTicks);
    endingPrevious = now;
  }
  function launch() {
    onlineRespawning = false;
    audio.reset();
    hud.setRecord();
    closePicker();
    input.clearMovement();
    aim.resetKeyboard();
    clock.resetTicks();
    courseLoader.require().showAim(null);
    lastHudTick = -1;
    countdownMs = battle.match.training ? 0 : startDelayMs;
    lastHudCall = null;
    if (battle.match.tick > 0) hud.skipCallouts(battle.match, battle.slot);
    else hud.resetCallouts();
    document.getElementById('overlay')!.hidden = true;
    hud.update(battle.match, null, battle.slot);
    renderCourse(0, 0, battle.match.tick > 0 ? undefined : 0);
    if (battle.round || playableViewport.matches) resume();
    else {
      battle.phase = 'paused';
      hud.showSettings(false);
    }
  }
  function renderCourse(
    dt: number,
    subtick: number,
    waitingSeconds?: number,
    refreshAim?: () => void,
  ) {
    const course = courseLoader.require();
    course.render(
      battle.match,
      dt,
      subtick,
      battle.slot,
      battle.outfits,
      waitingSeconds,
      device.get().hitCameraShake,
      battle.round ? null : battle.slot,
      refreshAim,
    );
    hud.drawCombatNumbers(
      battle.match.healthChanges,
      battle.match.tick + subtick,
      battle.slot,
      battle.match.tickRate,
      course.projectHealthChange,
    );
  }
  const canStepLocalBattle = () => !battle.match.result;
  function stepLocalBattle() {
    const wasOut = battle.match.combatants[battle.slot]!.respawn > 0;
    const tutorialStep = battle.tutorial?.current;
    battle.solo!.step();
    if (battle.tutorial && battle.tutorial.current !== tutorialStep) {
      syncTutorial(battle.tutorial);
      input.move();
    }
    if (battle.tutorial?.frozen) {
      aim.clear();
      clock.resetTicks();
      return;
    }
    if (wasOut && !battle.match.combatants[battle.slot]!.respawn) input.move();
  }

  function renderFrame() {
    if (battle.phase === 'ending') {
      renderEnding(performance.now());
      return;
    }
    if (battle.phase !== 'playing' && battle.phase !== 'countdown') return;
    if (battle.tutorial?.frozen || battle.reconnecting || battle.paused) return;
    const now = performance.now();
    if (device.get().showPerformance) {
      const fps = frameRate.frame(now);
      if (fps !== null) hud.showPerformance(fps, battle.room?.pingMs() ?? null, !!battle.round);
    }
    let elapsed = clock.frame(now);
    if (battle.phase === 'countdown') {
      // The host's first tick can reach a peer before its local countdown expires.
      if (battle.round && battle.match.tick > 0) countdownMs = 0;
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
      battle.phase = 'playing';
      countPlay('raid-match', battle.round ? 'online' : battle.tutorial ? 'tutorial' : 'solo');
      hud.showStartCountdown(0);
      updatePauseControls();
      if (!battle.round) input.move();
    }
    const dt = elapsed / 1000;
    const wasRespawning = battle.match.combatants[battle.slot]!.respawn > 0;
    const localSubtick = battle.round
      ? 0
      : clock.advance(dt, battle.match.tickRate, canStepLocalBattle, stepLocalBattle);
    if (battle.match.result && !battle.tutorial) {
      finishMatch();
      return;
    }
    const respawning = battle.match.combatants[battle.slot]!.respawn > 0;
    if (battle.round) {
      if (onlineRespawning && !respawning) input.move();
      onlineRespawning = respawning;
    }
    const lostAim = aim.clearInterrupted();
    const call = activeTeamCall(battle.match, battle.match.combatants[battle.slot]!.team);
    if (
      call !== lastHudCall ||
      Math.floor(battle.match.tick / 3) !== Math.floor(lastHudTick / 3) ||
      wasRespawning !== respawning ||
      lostAim
    ) {
      hud.update(battle.match, aim.keyboardSkill, battle.slot);
    } else if (battle.match.tick !== lastHudTick)
      hud.updateCombatControls(battle.match.combatants[battle.slot]!, aim.keyboardSkill);
    lastHudTick = battle.match.tick;
    lastHudCall = call;
    // The network owns whole ticks. Sample only the fraction before its next tick.
    const subtick = battle.clock?.subtick(now) ?? localSubtick;
    const refreshAim = aim.previewing() && !onlineInputBlocked() ? aim.refresh : undefined;
    renderCourse(battle.tutorial?.frozen ? 0 : Math.min(dt, 0.1), subtick, undefined, refreshAim);
    audio.update(battle.match, battle.slot);
  }

  function resetTutorialTime() {
    clock.restart(performance.now());
    clock.resetTicks();
  }

  return {
    launch,
    resume,
    openSettings,
    applyMatchPause,
    updatePauseControls,
    finishMatch,
    showResultSheet,
    stop: () => courseLoader.current?.stopRendering(renderFrame),
    resetTutorialTime,
    refreshHud: () => {
      lastHudTick = -1;
    },
  };
}

export type RaidBattleFrames = ReturnType<typeof createRaidBattleFrames>;
