import { RAID_TUTORIAL_MATCH } from '#content/raid/battle/tutorial-match.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { RaidMatch } from '#game/raid/raid-match.ts';
import { RaidReplayRecorder } from '#game/raid/replay/raid-replay-recorder.ts';
import { practiceRoster } from '#game/raid/session/raid-draft.ts';
import { RaidSimulation } from '#game/raid/session/raid-simulation.ts';
import { RaidTutorial } from '#game/raid/tutorial/raid-tutorial.ts';
import { playableViewport } from '../../launch/viewport-limit.ts';
import { matchLoadingRoster } from '../loading/match-loading-roster.ts';
import type { RaidBattleFrames } from './raid-battle-frames.ts';
import type { PrepareRaidCourse, RaidBattleScreen } from './raid-battle-screen.ts';
import type { RaidBattle } from './raid-battle-state.ts';

export function createRaidLocalSession(
  battle: RaidBattle,
  { canvas, audio, aim, input, hud }: RaidBattleScreen,
  frames: RaidBattleFrames,
  prepareCourse: PrepareRaidCourse,
  closeLobby: () => void,
) {
  async function launchSolo(
    chosenHero: HeroId,
    soloBots: readonly (HeroId | undefined)[],
    soloOutfit?: string,
    soloRageLoadout?: RaidBattleLoadout,
  ) {
    const roster = practiceRoster(chosenHero, soloBots);
    const ready = await prepareCourse({
      roster: matchLoadingRoster(roster, [{ slot: 0, actor: 1, outfit: soloOutfit }], 0),
    });
    if (!ready) return;
    battle.slot = 0;
    battle.outfits = [soloOutfit];
    battle.currentMatch = new RaidMatch(roster, ready.viewAspect, [soloRageLoadout ?? {}]);
    battle.recorder = new RaidReplayRecorder();
    battle.solo = new RaidSimulation(battle.match, new Set([battle.slot]), battle.recorder);
    frames.launch();
  }
  async function launchTraining(hero: HeroId) {
    const switching =
      (battle.phase === 'playing' || battle.phase === 'paused') && battle.match.training;
    if (
      battle.room ||
      battle.round ||
      (!switching && (battle.phase !== 'setup' || !playableViewport.matches))
    )
      return;
    battle.attempt++;
    closeLobby();
    if (switching) {
      frames.stop();
      aim.clear();
      audio.suspend();
      hud.reset();
    }
    const arena = await prepareCourse({ trainingHero: hero });
    if (!arena) return;
    battle.slot = 0;
    battle.outfits = [];
    battle.recorder = undefined;
    aim.forgetCursor();
    input.clearJets();
    battle.solo = new RaidSimulation(
      RaidMatch.trainingGround(hero, arena.viewAspect),
      new Set([battle.slot]),
    );
    battle.currentMatch = battle.solo.match;
    frames.launch();
  }
  async function launchTutorial() {
    if (battle.room || battle.phase !== 'setup' || !playableViewport.matches) return;
    battle.attempt++;
    closeLobby();
    const roster = matchLoadingRoster(RAID_TUTORIAL_MATCH.roster, [{ slot: 0, actor: 1 }], 0);
    const arena = await prepareCourse({ roster });
    if (!arena) return;
    battle.slot = 0;
    battle.outfits = [];
    battle.recorder = undefined;
    battle.solo = battle.tutorial = new RaidTutorial(arena.viewAspect);
    syncTutorial(battle.tutorial);
    frames.launch();
  }
  function syncTutorial(lesson: RaidTutorial) {
    const newMatch = battle.currentMatch !== lesson.match;
    if (newMatch || !lesson.controls.move) {
      input.clearMovement();
    }
    if (newMatch) {
      aim.clear();
      frames.refreshHud();
      battle.currentMatch = lesson.match;
      audio.reset();
      hud.resetCallouts();
    }
    hud.setTutorial(lesson.current);
    if (battle.phase === 'playing') canvas.inert = !lesson.controls.move;
  }
  function retryTutorial() {
    if (battle.phase !== 'playing' || !battle.tutorial?.retry()) return;
    syncTutorial(battle.tutorial);
    frames.launch();
  }

  return { launchSolo, launchTraining, launchTutorial, syncTutorial, retryTutorial };
}
