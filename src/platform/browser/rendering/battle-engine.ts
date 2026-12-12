import type {
  Capabilities,
  EngineDriver,
  StageRequirements,
} from '@run-and-raid/engine-core/contract/driver.ts';
import type { GraphicsFeature } from '@run-and-raid/engine-core/contract/options.ts';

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

/**
 * An engine every mode can draw with. Every mode builds the same contract frames, so an engine
 * offers one stage driver for all of them; a mode states only what its stage needs.
 */
export interface BattleEngine {
  /** The engine's name on the settings screen. */
  readonly label: string;
  /** The look features and graphics interfaces the settings screen offers for this engine. */
  readonly graphics: EngineGraphics;
  /** The engine's stage driver, which every mode's stage opens. */
  readonly driver: LoadStageDriver;
  /**
   * Whether the engine can draw a stage with these requirements here, answered without loading
   * the engine: the same answer as its driver's `available`. Always when absent.
   */
  readonly available?: (requirements: StageRequirements) => Promise<boolean>;
}
