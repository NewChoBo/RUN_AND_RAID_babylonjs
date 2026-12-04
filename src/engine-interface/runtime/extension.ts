import type { EngineExtensions, EngineStage } from '../contract/driver.ts';

/** `EngineStage.extension` for a driver that offers one entry of `EngineExtensions`. */
export function stageExtension<Own extends keyof EngineExtensions>(
  own: Own,
  handles: () => EngineExtensions[Own] | undefined,
): EngineStage['extension'] {
  return ((key: keyof EngineExtensions) =>
    key === own ? handles() : undefined) as EngineStage['extension'];
}
