import { RAID_COUNTERS } from '#game/raid/arena/raid-boss.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { RaidView } from '#game/raid/raid-view.ts';
import { isRaidScreenHash } from '../../navigation/game-navigation.ts';
import { createCombatAudio } from '../combat-audio.ts';
import { bindAudioUnlock, createCombatEffectPlayer } from '../effect-player.ts';
import type { MusicPlayer } from '../music-player.ts';
import { createRaidMusic } from './raid-music.ts';

export function createRaidAudio(player: MusicPlayer) {
  const music = createRaidMusic(player);
  const effects = createCombatEffectPlayer(['count', 'signal', 'ping']);
  const combat = createCombatAudio(effects.play, RAID_HZ, effects.takes);
  let seenCalls = new WeakSet<object>();
  let countdown = -1;
  let lastDischargeTick = -1;

  function electricCue(view: RaidView, slot: number) {
    const counter = view.hazard;
    if (!counter) return;
    const runner = view.combatants[slot]!;
    const activeTicks = counter.activeTicks ?? RAID_COUNTERS[counter.kind].active;
    let newest = lastDischargeTick;
    let volume = 0;
    for (const cell of counter.cells) {
      if (cell.phase !== 'impact') continue;
      const released = view.tick + cell.ticks - activeTicks;
      newest = Math.max(newest, released);
      if (released <= lastDischargeTick || view.tick - released > 3) continue;
      const distance = Math.hypot(runner.x - cell.x, runner.z - cell.z);
      volume = Math.max(volume, 0.3 * Math.max(0, 1 - distance / 22));
    }
    // One spatially attenuated crackle covers the whole row of simultaneous discharges.
    if (volume > 0) effects.play('spark', volume, counter.kind === 'low' ? 1.65 : 1.12);
    lastDischargeTick = newest;
  }

  function unlock() {
    if (!isRaidScreenHash(location.hash)) return;
    effects.unlock();
  }
  bindAudioUnlock(unlock);

  return {
    music,
    unlock,
    /** Load the sounds of a match's heroes while it loads. */
    prepareHeroes: combat.prepareHeroes,
    suspend() {
      music.pause();
      effects.suspend();
    },
    reset() {
      effects.stop();
      combat.reset();
      seenCalls = new WeakSet();
      countdown = -1;
      lastDischargeTick = -1;
    },
    skipPast(view: RaidView) {
      combat.skipPast(view);
      lastDischargeTick = view.tick;
      for (const call of view.calls) if (call) seenCalls.add(call);
    },
    count(seconds: number) {
      if (seconds === countdown) return;
      countdown = seconds;
      effects.play(seconds ? 'count' : 'signal', 0.29);
    },
    update(view: RaidView, slot: number) {
      electricCue(view, slot);
      combat.update(view, slot);
      const call = view.calls[view.combatants[slot]!.team];
      if (call && !seenCalls.has(call)) {
        seenCalls.add(call);
        effects.play('ping', 0.44, 1, Infinity);
      }
    },
  };
}
