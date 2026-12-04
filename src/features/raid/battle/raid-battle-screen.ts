import type { RaidHero } from '#game/raid/raid-match.ts';
import type { createRaidAudio } from '../../../platform/browser/audio/raid/raid-audio.ts';
import type { RaidStage } from '../../../platform/browser/rendering/raid/raid-stage.ts';
import type { MatchLoadingRoster } from '../loading/match-loading-roster.ts';
import type { createRaidCourseLoader } from '../loading/raid-course-loader.ts';
import type { createRaidBattleAim } from './raid-battle-aim.ts';
import type { RaidBattleInput } from './raid-battle-input.ts';
import type { createRaidHud } from './raid-hud.ts';

export interface RaidBattleScreen {
  canvas: HTMLCanvasElement;
  courseLoader: ReturnType<typeof createRaidCourseLoader>;
  hud: ReturnType<typeof createRaidHud>;
  audio: ReturnType<typeof createRaidAudio>;
  aim: ReturnType<typeof createRaidBattleAim>;
  input: RaidBattleInput;
}

export interface RaidCourseRequest {
  roster?: MatchLoadingRoster;
  replay?: boolean;
  trainingHero?: RaidHero;
  background?: boolean;
}

export type PrepareRaidCourse = (request: RaidCourseRequest) => Promise<RaidStage | undefined>;
