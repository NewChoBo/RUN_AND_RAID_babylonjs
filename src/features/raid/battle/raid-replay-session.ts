import type { RaidReplaySource } from '#game/raid/replay/raid-replay.ts';
import { loadRaidReplay } from '../../../platform/browser/storage/raid/raid-history.ts';
import { closeLoadingScreen } from '../loading/loading-screen.ts';
import { matchLoadingRoster } from '../loading/match-loading-roster.ts';
import { showReplayError } from '../replay/raid-replay-controls.ts';
import type { createRaidPlayback } from '../replay/raid-replay-playback.ts';
import type { PrepareRaidCourse, RaidBattleScreen } from './raid-battle-screen.ts';
import type { RaidBattle } from './raid-battle-state.ts';

export function createRaidReplaySession(
  battle: RaidBattle,
  { canvas, hud, audio }: RaidBattleScreen,
  prepareCourse: PrepareRaidCourse,
) {
  let playback: ReturnType<typeof createRaidPlayback> | undefined;
  let replayError: HTMLElement | undefined;
  function failReplay() {
    playback?.dispose();
    playback = undefined;
    closeLoadingScreen();
    hud.reset();
    battle.phase = 'replay';
    replayError?.remove();
    replayError = showReplayError();
  }
  async function enterReplay(entry: string | RaidReplaySource) {
    const token = ++battle.attempt;
    battle.phase = 'loading';
    try {
      const replay = typeof entry === 'string' ? await loadRaidReplay(entry) : entry;
      if (token !== battle.attempt) return;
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
      if (token !== battle.attempt) return;
      battle.slot = replay.slot;
      const roster = matchLoadingRoster(
        tape.heroes,
        tape.humanSlots.map((slot) => ({
          slot,
          actor: slot + 1,
          outfit: outfits[slot],
        })),
        battle.slot,
      );
      const arena = await prepareCourse({ roster, replay: true });
      if (!arena || token !== battle.attempt) return;
      battle.phase = 'replay';
      canvas.inert = true;
      playback = createRaidPlayback(player, replay, arena, hud, audio, failReplay);
      playback.start();
    } catch {
      if (token === battle.attempt) failReplay();
    }
  }

  return {
    enter: enterReplay,
    fail: failReplay,
    get playback() {
      return playback;
    },
    dispose() {
      playback?.dispose();
      playback = undefined;
      replayError?.remove();
      replayError = undefined;
    },
  };
}
