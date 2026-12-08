import type { EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import type { CreateSurvivalView } from './survivors/survival-view.ts';

/** A stage driver that draws into a canvas, loaded when a mode first needs it. */
export type LoadStageDriver = () => Promise<EngineDriver<HTMLCanvasElement>>;

export interface SurvivalEngine {
  /** The engine's stage driver. Survival opens the shared stage on it. */
  readonly driver?: LoadStageDriver;
  /** An engine that has not moved onto a stage driver draws survival frames itself. */
  readonly createView?: CreateSurvivalView;
  readonly supports?: (hero: string, encounter: string) => boolean | Promise<boolean>;
}

export interface RaidEngine {
  /** The engine's stage driver with what the raid registers on it. */
  readonly driver: LoadStageDriver;
}

export interface BattleEngine {
  readonly fieldDriver?: LoadStageDriver;
  readonly raid?: RaidEngine;
  readonly survival?: SurvivalEngine;
}
