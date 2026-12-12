import { effectKinds, type EffectCatalog } from './catalog.ts';

export interface CatalogCheck {
  /** Ids the caller plays, each of which the catalog must hold. */
  readonly referenced?: readonly string[];
  /**
   * Words no id may hold, such as the caller's hero ids and mode names, so that effects stay
   * named by their shape. A word matches whole words of an id: `orc` is not in `hit/force`.
   */
  readonly forbidden?: readonly string[];
}

const idForm = /^([a-z0-9]+(?:-[a-z0-9]+)*)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** A text as `-word-word-`, so that one such string holds another only at word bounds. */
const words = (text: string) => `-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`;

/** What is wrong with a catalog, one line each. Empty when nothing is. */
export function checkCatalog(catalog: EffectCatalog, check: CatalogCheck = {}): string[] {
  const problems: string[] = [];
  const kinds: readonly string[] = effectKinds;
  const ids = new Set<string>();
  const entries = [
    ...catalog.elements.map((element) => ({ id: element.id, kind: element.kind as string })),
    ...catalog.recipes.map(({ id }) => ({ id, kind: undefined })),
  ];
  for (const { id, kind } of entries) {
    if (ids.has(id)) problems.push(`${id} is listed more than once`);
    ids.add(id);
    const prefix = idForm.exec(id)?.[1];
    if (!prefix) problems.push(`${id} is not <kind>/<name> in lower-case words`);
    else if (!kinds.includes(prefix)) problems.push(`${id} begins with an unknown kind ${prefix}`);
    if (kind !== undefined && prefix && kind !== prefix)
      problems.push(`${id} is of kind ${kind}, not ${prefix}`);
    for (const word of check.forbidden ?? [])
      if (words(id).includes(words(word))) problems.push(`${id} names ${word}`);
  }
  const elements = new Set(catalog.elements.map(({ id }) => id));
  for (const recipe of catalog.recipes)
    for (const part of recipe.parts)
      if (!elements.has(part.element))
        problems.push(`${recipe.id} plays ${part.element}, which is no element`);
  for (const id of check.referenced ?? [])
    if (!ids.has(id)) problems.push(`${id} is played but not in the catalog`);
  const files = new Map<string, string>();
  for (const element of catalog.elements)
    for (const file of element.files)
      for (const name of new Set([file.url, file.asset])) {
        const owner = files.get(name);
        if (owner !== undefined) problems.push(`${element.id} and ${owner} both use ${name}`);
        else files.set(name, element.id);
      }
  return problems;
}
