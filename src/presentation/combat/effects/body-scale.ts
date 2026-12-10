import { bodyHeight } from '#game/terrain/terrain.ts';

/** How big a body stands, in metres: its height from the feet and its radius on the ground. */
export interface FxBody {
  readonly height: number;
  readonly radius: number;
}

/** A hero's body: what status effects around a body are drawn for at their authored size. */
export const standardFxBody: FxBody = { height: bodyHeight, radius: 0.5 };

/**
 * How much a status effect around a body grows so the body does not hide it. `around` scales
 * distances out from the body's middle, `up` heights up it and `size` the size of each sprite.
 * None falls below 1: a body smaller than a hero keeps the authored look.
 */
export interface FxBodyScale {
  readonly around: number;
  readonly up: number;
  readonly size: number;
}

export const unitFxBodyScale: FxBodyScale = { around: 1, up: 1, size: 1 };

export function fxBodyScale(body: FxBody | undefined): FxBodyScale {
  if (!body) return unitFxBodyScale;
  const around = Math.max(1, body.radius / standardFxBody.radius);
  const up = Math.max(1, body.height / standardFxBody.height);
  return { around, up, size: Math.sqrt(around * up) };
}

/**
 * A target that is not a combatant, such as a wagon with its rider: the height its body stands
 * from and how much status effects around it grow.
 */
export interface FxObjectiveBody {
  readonly floor: number;
  readonly scale: FxBodyScale;
}

export function fxObjectiveBody(body: FxBody, floor = 0): FxObjectiveBody {
  return { floor, scale: fxBodyScale(body) };
}
