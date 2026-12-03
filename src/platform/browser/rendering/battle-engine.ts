import type { OpenRaidCourse } from './raid-course.ts';
import type { CreateSurvivalView } from './survival-view.ts';

export interface SurvivalEngine {
  readonly createView: CreateSurvivalView;
  readonly supports?: (hero: string, encounter: string) => boolean | Promise<boolean>;
}

export interface BattleEngine {
  readonly openRaidCourse?: OpenRaidCourse;
  readonly survival?: SurvivalEngine;
}
