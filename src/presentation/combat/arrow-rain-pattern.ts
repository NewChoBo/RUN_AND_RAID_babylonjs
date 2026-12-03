import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';

const style = longshotFx.skills.w.arrowRain;

function layout(seed: number) {
  let state = seed >>> 0;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  }
  function between([min, max]: readonly [number, number]) {
    return min + (max - min) * random();
  }
  return Array.from({ length: style.drops }, (_, index) => {
    const bearing = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * style.maxRadiusFraction;
    return {
      x: Math.cos(bearing) * radius,
      z: Math.sin(bearing) * radius,
      landing: (index + 1.4 * random()) / (style.drops + 1),
      flight: between(style.flightSeconds) * authoredCombatHz,
      height: between(style.altitudeMetres),
      linger: between(style.lingerSeconds) * authoredCombatHz,
    };
  });
}

export const arrowRainLayouts = Array.from({ length: style.layouts }, (_, index) =>
  layout(index + 1),
);
