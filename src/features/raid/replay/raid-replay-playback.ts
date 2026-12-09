import { t } from '#content/locales/locale.ts';
import { resultBannerMs, wreckAfterBannerMs } from '#content/raid/session/match-format.ts';
import { millisecondsToTicks } from '#game/session/tick-time.ts';
import type { RaidReplayPlayer } from '#game/raid/replay/raid-replay-player.ts';
import type { RaidReplaySource } from '#game/raid/replay/raid-replay.ts';
import type { RaidStage } from '../../../platform/browser/rendering/raid/raid-stage.ts';
import type { createRaidAudio } from '../../../platform/browser/audio/raid/raid-audio.ts';
import type { createRaidHud } from '../battle/raid-hud.ts';
import { createReplayControls } from './raid-replay-controls.ts';
import { playableViewport } from '../../launch/viewport-limit.ts';
import { createRaidReplayTimelineView } from './raid-replay-timeline-view.ts';

export function createRaidPlayback(
  player: RaidReplayPlayer,
  { tape, slot, outfits }: RaidReplaySource,
  course: RaidStage,
  hud: ReturnType<typeof createRaidHud>,
  audio: ReturnType<typeof createRaidAudio>,
  failed: () => void,
) {
  const ticks = tape.durationTicks;
  const { tickRate } = player;
  const battleAt = tape.timeline?.battleAt ?? 0;
  const timeline = tape.timeline ? createRaidReplayTimelineView(tape.timeline) : undefined;
  let preparation = 0;
  let showingPrep = battleAt > 0;
  let viewSlot = slot;
  const endingDuration = millisecondsToTicks(
    resultBannerMs + (tape.result.reason === 'destruction' ? wreckAfterBannerMs : 0),
    tickRate,
  );
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let endingTicks = 0;
  let playing = false,
    rate = 1,
    previous = 0,
    fraction = 0,
    lastHudTick = -1;
  const controls = createReplayControls(battleAt + ticks, tickRate, tape.heroes, slot, {
    toggle() {
      if (playing) pause();
      else {
        if (player.match.tick === ticks && !seek(0)) return;
        play();
      }
    },
    seek,
    toggleChat: tape.timeline?.chat.length ? timeline?.toggle : undefined,
    speed(value) {
      rate = value;
      previous = performance.now();
    },
    view(next) {
      if (viewSlot === next || !player.match.combatants[next]) return;
      viewSlot = next;
      lastHudTick = -1;
      audio.skipPast(player.match);
      hud.skipCallouts(player.match, viewSlot);
      draw(0);
    },
  });

  function updateControls() {
    const { result, combatants, tick } = player.match;
    const verdict =
      result &&
      (result.winner === 'draw'
        ? 'draw'
        : result.winner === combatants[viewSlot]!.team
          ? 'win'
          : 'lose');
    controls.update(preparation + tick, playing, verdict ? t('raid', verdict) : undefined);
  }
  function draw(dt: number) {
    const match = player.match;
    timeline?.update(preparation + match.tick);
    if (showingPrep) {
      updateControls();
      return;
    }
    // All recorded inputs, including the original player's jump, arrive on a fixed tick.
    if (match.result) course.renderEnding(match, endingTicks, dt, viewSlot, outfits, null);
    else course.render(match, dt, fraction, viewSlot, outfits, undefined, false, null);
    hud.drawCombatNumbers(
      match.healthChanges,
      match.tick + (match.result ? endingTicks : fraction),
      viewSlot,
      match.tickRate,
      course.projectHealthChange,
    );
    if (lastHudTick !== match.tick) {
      hud.updateSpectator(match, viewSlot);
      lastHudTick = match.tick;
    }
    if (match.result) hud.updateEnding(match, viewSlot, endingTicks);
    updateControls();
  }
  function pause() {
    if (!playing) return;
    playing = false;
    course.stopRendering(frame);
    audio.suspend();
    updateControls();
  }
  function play() {
    if (playing || !playableViewport.matches || document.hidden) return;
    previous = performance.now();
    playing = true;
    audio.unlock();
    if (!player.match.result) audio.music.play(showingPrep ? 'draft' : 'battle');
    course.startRendering(frame);
    updateControls();
  }
  function seek(tick: number) {
    try {
      preparation = Math.min(tick, battleAt);
      syncPreparation();
      player.seek(tick - preparation);
      fraction = 0;
      const ended = player.match.tick >= ticks;
      endingTicks = ended ? endingDuration : 0;
      lastHudTick = -1;
      audio.reset();
      audio.skipPast(player.match);
      hud.skipCallouts(player.match, viewSlot);
      if (ended) {
        audio.music.stop();
        pause();
      } else if (playing) audio.music.play(showingPrep ? 'draft' : 'battle');
      draw(0);
      previous = performance.now();
      return true;
    } catch {
      failed();
      return false;
    }
  }
  function syncPreparation() {
    const next = preparation < battleAt;
    if (showingPrep === next) return;
    showingPrep = next;
    lastHudTick = -1;
    if (next) hud.reset();
    else hud.spectate();
  }
  function frame() {
    if (!playing) return;
    const now = performance.now();
    const elapsed = (Math.min(Math.max(0, now - previous), 250) / 1000) * rate;
    previous = now;
    fraction += elapsed * tickRate;
    if (showingPrep) {
      const advance = Math.min(Math.floor(fraction), battleAt - preparation);
      preparation += advance;
      fraction -= advance;
      syncPreparation();
      if (showingPrep) {
        draw(0);
        return;
      }
      audio.music.play('battle');
    }
    const steps = Math.min(Math.floor(fraction), ticks - player.match.tick);
    try {
      if (steps) player.step(steps);
    } catch {
      failed();
      return;
    }
    fraction -= steps;
    if (player.match.tick === ticks) {
      audio.music.stop();
      endingTicks = reducedMotion.matches
        ? endingDuration
        : Math.min(endingDuration, endingTicks + fraction);
      fraction = 0;
    }
    draw(elapsed);
    audio.update(player.match, viewSlot);
    if (player.match.tick === ticks && endingTicks === endingDuration) pause();
  }
  return {
    get match() {
      return player.match;
    },
    get viewSlot() {
      return viewSlot;
    },
    start() {
      if (!showingPrep) hud.spectate();
      audio.reset();
      draw(0);
      controls.focus();
      play();
    },
    pause,
    dispose() {
      pause();
      audio.music.stop();
      controls.dispose();
      timeline?.dispose();
    },
  };
}
