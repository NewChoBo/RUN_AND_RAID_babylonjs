/**
 * How strong an element is over its life, named by the job the element does. `t` runs from 0
 * when the element appears to 1 when it is gone. docs/architecture/FX.md says which class of
 * element uses which curve; a sampler picks one of these instead of writing its own formula.
 */

/**
 * Bodies and boundaries: full for `hold`, then a straight fade to nothing. The original effects
 * stay at their brightest for about a third of their life before they dim, so that is the hold
 * when a style names none.
 */
export function heldFade(age: number, life: number, hold = life / 3) {
  if (age <= hold) return 1;
  return life > hold ? Math.max(0, 1 - (age - hold) / (life - hold)) : 0;
}

/** Sparks, afterglow and small lights: a straight fade from the first moment. */
export const fadeOut = (t: number) => Math.max(0, 1 - t);

/**
 * Cores and streaks: brightest at once, with most of it gone early. A higher `sharpness` goes
 * sooner; 1 is a straight fade.
 */
export const flashOut = (t: number, sharpness = 2) => Math.max(0, 1 - t) ** sharpness;

/** Wisps and haze: rises out of nothing, then sinks back. */
export const swell = (t: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
