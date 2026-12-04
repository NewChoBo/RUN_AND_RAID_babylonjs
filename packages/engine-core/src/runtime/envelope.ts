/**
 * The curves of an effect, named by the job they do. `t` runs from 0 when an element appears to 1
 * when it is gone or has arrived. docs/architecture/FX.md says which class of element uses which;
 * a sampler or an engine adapter picks one of these instead of writing its own formula.
 */

/**
 * How far something thrown has come: fast at first, slowing to a stop. `drag` 2 is the usual
 * shockwave or spark, 3 stops harder, and 1 moves at an even pace.
 */
export const easeOut = (t: number, drag = 2) => 1 - Math.max(0, 1 - Math.max(0, t)) ** drag;

/** The size of something that starts at a share of its full size and spreads to all of it. */
export const spreadFrom = (start: number, t: number, drag = 2) =>
  start + (1 - start) * easeOut(t, drag);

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
