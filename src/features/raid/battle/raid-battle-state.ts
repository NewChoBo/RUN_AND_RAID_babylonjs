import type { RaidMatch } from '#game/raid/raid-match.ts';
import type { RaidReplayRecorder } from '#game/raid/replay/raid-replay-recorder.ts';
import type { RaidReplayTimelineRecorder } from '#game/raid/replay/raid-replay-timeline.ts';
import type { RaidResumeTicket } from '#game/raid/session/raid-resume.ts';
import type { RaidRound } from '#game/raid/session/raid-round.ts';
import type { RaidSimulation } from '#game/raid/session/raid-simulation.ts';
import type { RaidTutorial } from '#game/raid/tutorial/raid-tutorial.ts';
import type { RaidRoom } from '../../../platform/photon/raid/raid-room.ts';
import type { createRaidOnlineClock } from './raid-online-clock.ts';

export type RaidBattlePhase =
  'setup' | 'loading' | 'countdown' | 'playing' | 'paused' | 'ending' | 'finished' | 'replay';

/** State shared by the screen and the session currently driving it. */
export class RaidBattle {
  phase: RaidBattlePhase = 'setup';
  /** Invalidates pending asynchronous work when the screen exits or starts another session. */
  attempt = 0;
  slot = 0;
  outfits: (string | undefined)[] = [];
  currentMatch?: RaidMatch;
  solo?: RaidSimulation | RaidTutorial;
  tutorial?: RaidTutorial;
  room?: RaidRoom;
  round?: RaidRound;
  clock?: ReturnType<typeof createRaidOnlineClock>;
  reconnecting = false;
  resumeTicket?: RaidResumeTicket;
  recorder?: RaidReplayRecorder;
  timeline?: RaidReplayTimelineRecorder;

  /** Gameplay and frame callbacks run only after a session supplies its match. */
  get match(): RaidMatch {
    if (!this.currentMatch) throw new Error('Raid match is not ready');
    return this.currentMatch;
  }

  get paused() {
    return this.clock?.paused ?? false;
  }
}
