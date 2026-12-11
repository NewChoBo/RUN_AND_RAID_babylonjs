import type { Capabilities, EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import type { GraphicsFeature } from '@run-and-raid/engine-core/contract/options.ts';
import type { CreatePracticeView } from './practice-view.ts';

/** A graphics setting of the settings screen. */
export type GraphicsSettingKey = GraphicsFeature | 'resolution' | 'fpsLimit' | 'api';

/** What the settings screen offers on an engine, known before the engine loads. */
export interface EngineGraphics extends Pick<Capabilities, 'features' | 'apis'> {
  /**
   * Settings the engine reads only when a stage opens. A change during a match applies from the
   * next one; the others apply at once.
   */
  readonly onOpen: readonly GraphicsSettingKey[];
}

/** A stage driver that draws into a canvas, loaded when a mode first needs it. */
export type LoadStageDriver = () => Promise<EngineDriver<HTMLCanvasElement>>;

export interface PracticeEngine {
  /** The engine's stage driver. The practice field opens the shared stage on it. */
  readonly driver?: LoadStageDriver;
  /** An engine that has not moved onto a stage driver draws practice frames itself. */
  readonly createView?: CreatePracticeView;
  readonly supports?: (hero: string, encounter: string) => boolean | Promise<boolean>;
}

/**
 * What an engine offers every mode. A mode that needs its own custom draws on an engine keeps
 * that driver in its own host folder (`rendering/<mode>/`).
 */
export interface BattleEngine {
  /** The look features and graphics interfaces the settings screen offers for this engine. */
  readonly graphics: EngineGraphics;
  /** The engine's plain stage driver, with no mode's custom draws. */
  readonly fieldDriver?: LoadStageDriver;
  readonly practice?: PracticeEngine;
}
