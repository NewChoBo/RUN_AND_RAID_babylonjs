import { raidText } from '../content/locales/run-and-raid.ts';
import { resultBannerMs, wreckAfterBannerMs } from '../content/raid/match-format.ts';
import { RAID_HZ } from '../game/raid/raid-rules.ts';
import type { RaidReplayPlayer } from '../game/raid/raid-replay.ts';
import type { openRaidCourse } from '../platform/babylon/raid/raid-course.ts';
import type { createRaidAudio } from '../platform/browser/raid-audio.ts';
import type { RaidRecordSummary } from '../platform/browser/raid-history.ts';
import type { createRaidHud } from '../ui/raid-hud.ts';
import { createReplayControls } from '../ui/raid-replay-controls.ts';
import { playableViewport } from '../ui/viewport-limit.ts';

export function createRaidPlayback(
  player: RaidReplayPlayer,
  record: RaidRecordSummary,
  course: Awaited<ReturnType<typeof openRaidCourse>>,
  hud: ReturnType<typeof createRaidHud>,
  audio: ReturnType<typeof createRaidAudio>,
  failed: () => void,
) {
  const { slot, ticks } = record;
  const outfits = record.runners.map((r) => r.outfit);
  const endingDuration =
    ((resultBannerMs + (record.result.reason === 'destruction' ? wreckAfterBannerMs : 0)) *
      RAID_HZ) /
    1000;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let endingTicks = 0;
  let playing = false,
    rate = 1,
    previous = 0,
    fraction = 0,
    lastHudTick = -1;
  const controls = createReplayControls(ticks, {
    toggle() {
      if (playing) pause();
      else {
        if (player.match.tick === ticks && !seek(0)) return;
        play();
      }
    },
    seek,
    speed(value) {
      rate = value;
      previous = performance.now();
    },
  });

  function updateControls() {
    const { result, runners, tick } = player.match;
    const verdict =
      result &&
      (result.winner === 'draw' ? 'draw' : result.winner === runners[slot]!.team ? 'win' : 'lose');
    controls.update(tick, playing, verdict ? raidText(verdict) : undefined);
  }
  function draw(dt: number) {
    const match = player.match;
    // All recorded inputs, including the original player's jump, arrive on a fixed tick.
    if (match.result) course.renderEnding(match, endingTicks, dt, slot, outfits, null);
    else course.render(match, dt, fraction, slot, outfits, undefined, false, null);
    hud.drawCombatNumbers(
      match.healthChanges,
      match.tick + (match.result ? endingTicks : fraction),
      slot,
      course.projectHealthChange,
    );
    if (lastHudTick !== match.tick) {
      hud.updateSpectator(match, slot);
      lastHudTick = match.tick;
    }
    if (match.result) hud.updateEnding(match, slot, endingTicks);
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
    course.startRendering(frame);
    updateControls();
  }
  function seek(tick: number) {
    try {
      player.seek(tick);
      fraction = 0;
      endingTicks = tick >= ticks ? endingDuration : 0;
      lastHudTick = -1;
      audio.reset();
      audio.skipPast(player.match);
      if (tick >= ticks) pause();
      draw(0);
      previous = performance.now();
      return true;
    } catch {
      failed();
      return false;
    }
  }
  function frame() {
    if (!playing) return;
    const now = performance.now();
    const elapsed = (Math.min(Math.max(0, now - previous), 250) / 1000) * rate;
    previous = now;
    fraction += elapsed * RAID_HZ;
    const steps = Math.min(Math.floor(fraction), ticks - player.match.tick);
    try {
      if (steps) player.step(steps);
    } catch {
      failed();
      return;
    }
    fraction -= steps;
    if (player.match.tick === ticks) {
      endingTicks = reducedMotion.matches
        ? endingDuration
        : Math.min(endingDuration, endingTicks + fraction);
      fraction = 0;
    }
    draw(elapsed);
    audio.update(player.match, slot);
    if (player.match.tick === ticks && endingTicks === endingDuration) pause();
  }
  return {
    get match() {
      return player.match;
    },
    start() {
      hud.spectate();
      audio.reset();
      draw(0);
      controls.focus();
      play();
    },
    pause,
    dispose() {
      pause();
      controls.dispose();
    },
  };
}
