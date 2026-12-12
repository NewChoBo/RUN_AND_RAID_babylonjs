import type { Capabilities, StageFile, StageRequirements } from '../contract/driver.ts';
import type { StageSpec } from '../contract/stage.ts';

/** A stage of nothing: whether a driver can run here at all. */
export const NO_STAGE_REQUIREMENTS: StageRequirements = { files: [], poseLayers: false };

/**
 * What a stage needs of a driver, read from the spec a mode builds: the files of its models and
 * ground textures, once each, and whether its models play clips. Models a stage adds later with
 * `prepare` are not known here; a driver shows a model it cannot load as it does any other.
 */
export function stageRequirements(spec: StageSpec): StageRequirements {
  const files = new Map<string, StageFile>();
  const add = (url: string, asset: string) => {
    if (url && !files.has(url)) files.set(url, { url, asset });
  };
  for (const { url, asset } of spec.models) add(url, asset);
  for (const item of spec.statics)
    if (item.kind === 'ground' && item.texture) add(item.texture.url, item.texture.asset);
  return {
    files: [...files.values()],
    // A model without `takes` plays every take it has.
    poseLayers: spec.models.some(({ takes }) => !takes || takes.length > 0),
  };
}

/** Whether a driver with these capabilities can draw what a stage asks of it. */
export const meetsCapabilities = (
  capabilities: Pick<Capabilities, 'poseLayers'>,
  requirements: StageRequirements,
) => capabilities.poseLayers || !requirements.poseLayers;
