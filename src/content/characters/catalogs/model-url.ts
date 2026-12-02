declare const __MODEL_VERSIONS__: Record<string, string>;

export function versionedModelUrl(path: string) {
  const revision = __MODEL_VERSIONS__[path];
  return revision ? path + '?v=' + revision : path;
}
