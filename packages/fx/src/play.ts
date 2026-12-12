import type { EffectDraw, PlainDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { EffectSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import {
  composeMat4,
  transformPoint,
  yawPitchRollQuat,
} from '@run-and-raid/engine-core/rig/matrix.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import {
  effectSpec,
  type EffectCatalog,
  type EffectElement,
  type EffectRecipePart,
  type EffectTint,
} from './catalog.ts';

/** One playing of an effect at one moment. */
export interface EffectPlaying {
  /** A recipe's or an element's id. */
  readonly effect: string;
  /** Names this playing across frames, such as an event id and its target. */
  readonly instance: string;
  /** 60ths of a second since it began, with the part of a frame between two frames. */
  readonly frame: number;
  readonly position: Vec3;
  /** Turns like a node: `pitch`, then `yaw` from +Z toward +X. Recipe offsets turn with it. */
  readonly yaw: number;
  readonly pitch?: number;
  readonly scale?: number;
  readonly tint?: EffectTint;
  /** Another look of the same effect: different seeds. */
  readonly variant?: number;
  /** The code-drawn look of each part, by its index, where the part cannot be played. */
  readonly fallback?: readonly (readonly PlainDraw[] | undefined)[];
}

interface Part {
  readonly index: number;
  readonly element: EffectElement;
  readonly part: EffectRecipePart;
}

const resolved = new WeakMap<EffectCatalog, Map<string, readonly Part[]>>();

/** What an id plays: a recipe's parts, or an element alone. Empty when the catalog lacks it. */
function partsOf(catalog: EffectCatalog, id: string): readonly Part[] {
  let ids = resolved.get(catalog);
  if (!ids) {
    ids = new Map();
    const elements = new Map(catalog.elements.map((element) => [element.id, element]));
    for (const element of catalog.elements)
      ids.set(element.id, [{ index: 0, element, part: { element: element.id } }]);
    for (const recipe of catalog.recipes)
      ids.set(
        recipe.id,
        recipe.parts.flatMap((part, index) => {
          const element = elements.get(part.element);
          return element ? [{ index, element, part }] : [];
        }),
      );
    resolved.set(catalog, ids);
  }
  return ids.get(id) ?? [];
}

/** How long an effect plays, in 60ths of a second: until its last part ends. */
export const effectLength = (catalog: EffectCatalog, id: string) =>
  Math.max(
    0,
    ...partsOf(catalog, id).map(({ element, part }) => (part.delay ?? 0) + element.length),
  );

/** The files a stage loads before frames name the effect, one per element. */
export const effectSpecs = (catalog: EffectCatalog, id: string): EffectSpec[] => [
  ...new Map(partsOf(catalog, id).map(({ element }) => [element.id, effectSpec(element)])).values(),
];

/**
 * A repeatable seed for one part of a playing, the same in every replay, on every client and in
 * every JavaScript engine (FNV-1a).
 */
function seedOf(instance: string, variant: number, part: number) {
  let hash = 0x811c9dc5;
  const mix = (value: number) => (hash = Math.imul(hash ^ value, 0x01000193));
  for (let index = 0; index < instance.length; index++) mix(instance.charCodeAt(index));
  mix(variant);
  mix(part);
  return hash & 0x7fffffff;
}

const channels = (color: string) => {
  const digits = color.slice(1);
  const value = parseInt(
    digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits,
    16,
  );
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

/** Two tints laid over each other: colours and opacities multiplied. */
function multiply(a: EffectTint | undefined, b: EffectTint | undefined): EffectTint | undefined {
  if (!a || !b) return a ?? b;
  const other = channels(b.color);
  const color = channels(a.color)
    .map((value, index) =>
      Math.round((value * other[index]!) / 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
  return { color: '#' + color, opacity: a.opacity * b.opacity };
}

/**
 * The draws of a playing at its moment: one for each part that has begun and not yet run its
 * length, none for an unknown id. Each part's seed comes from the instance, the variant and the
 * part's index, so the same moment looks the same in a replay and when reached by seeking.
 */
export function effectDraws(catalog: EffectCatalog, playing: EffectPlaying): EffectDraw[] {
  const { instance, position, yaw, pitch } = playing;
  const scale = playing.scale ?? 1;
  const parts = partsOf(catalog, playing.effect);
  const place = parts.some(({ part }) => part.offset)
    ? composeMat4(position, yawPitchRollQuat(yaw, pitch), { x: scale, y: scale, z: scale })
    : undefined;
  return parts.flatMap(({ index, element, part }): EffectDraw[] => {
    const frame = playing.frame - (part.delay ?? 0);
    if (frame < 0 || frame > element.length) return [];
    const partScale = scale * (part.scale ?? 1);
    const tint = multiply(playing.tint, part.tint);
    return [
      {
        kind: 'effect',
        effect: element.id,
        instance: `${instance}#${index}`,
        frame,
        seed: seedOf(instance, playing.variant ?? 0, index),
        position: place && part.offset ? transformPoint(place, part.offset) : position,
        yaw,
        ...(pitch && { pitch }),
        ...(partScale !== 1 && { scale: partScale }),
        ...(tint && { tint }),
        fallback: playing.fallback?.[index] ?? [],
      },
    ];
  });
}
