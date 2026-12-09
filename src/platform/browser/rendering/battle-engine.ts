import type { EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import type { CreatePracticeView } from './practice-view.ts';

/** A stage driver that draws into a canvas, loaded when a mode first needs it. */
export type LoadStageDriver = () => Promise<EngineDriver<HTMLCanvasElement>>;

export interface PracticeEngine {
  /** The engine's stage driver. The practice field opens the shared stage on it. */
  readonly driver?: LoadStageDriver;
  /** An engine that has not moved onto a stage driver draws practice frames itself. */
  readonly createView?: CreatePracticeView;
  readonly supports?: (hero: string, encounter: string) => boolean | Promise<boolean>;
}

export interface RaidEngine {
  /** The engine's stage driver with what the raid registers on it. */
  readonly driver: LoadStageDriver;
}

export interface BattleEngine {
  readonly fieldDriver?: LoadStageDriver;
  readonly raid?: RaidEngine;
  readonly practice?: PracticeEngine;
}
