import type { Capabilities, StageFile, StageRequirements } from '../contract/driver.ts';
import type { StageSpec } from '../contract/stage.ts';

/** A stage of nothing: whether a driver can run here at all. */
export const NO_STAGE_REQUIREMENTS: StageRequirements = { files: [], poseLayers: false };

/**
 * What a stage needs of a driver, read from the spec a mode builds: the files of its models and
 * ground textures, once each, whether its models play clips and whether they carry parts or paints. Models a stage adds later with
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
    modelParts: spec.models.some(({ parts, paints }) => !!parts?.length || !!paints?.length),
  };
}

/**
 * The name an engine that imports its assets ahead of time keeps a file under: its path below the
 * app's `public` folder, such as `assets/monsters/green-blob.glb`. Files from anywhere else, such
 * as a player's own models, are in no bake. The Unity bake (engines/unity/StageAssets.cs) and the
 * Unreal core (`BakedKey` in engines/unreal StageCore) read addresses the same way.
 */
export function bakedAssetKey(url: string) {
  const path = url.split(/[?#]/, 1)[0]!;
  const found = /(?:^|\/)(assets\/[^/].*)$/.exec(path)?.[1];
  if (!found) return undefined;
  try {
    return decodeURIComponent(found);
  } catch {
    return undefined;
  }
}

/** Whether every file a stage asks for is among the files an engine's bake carries. */
export const bakedAll = (requirements: StageRequirements, baked: ReadonlySet<string>) =>
  requirements.files.every(({ url }) => {
    const key = bakedAssetKey(url);
    return key !== undefined && baked.has(key);
  });

/** Whether a driver with these capabilities can draw what a stage asks of it. */
export const meetsCapabilities = (
  capabilities: Pick<Capabilities, 'poseLayers' | 'modelParts'>,
  requirements: StageRequirements,
) =>
  (capabilities.poseLayers || !requirements.poseLayers) &&
  (capabilities.modelParts !== false || !requirements.modelParts);
