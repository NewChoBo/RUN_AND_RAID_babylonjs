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

const slope = Math.tan(style.angle);

/**
 * The arrows in the air or planted at `age` ticks after the rain starts, relative to its centre.
 * `age` and `duration` are match ticks at `tickRate`; each drop's own clock is in authored ticks.
 * Both renderers draw these drops on the same road-anchored centre.
 */
export function sampleArrowRain(
  radius: number,
  age: number,
  duration: number,
  castId: number,
  reducedMotion: boolean,
  tickRate = authoredCombatHz,
) {
  const pattern = arrowRainLayouts[castId % arrowRainLayouts.length]!;
  const span = Math.max(
    0,
    duration / tickRate - style.firstLandingSeconds - style.lastLandingLeadSeconds,
  );
  const drops = [];
  for (let i = 0; i < pattern.length; i++) {
    if (reducedMotion && i % 2 === 1) continue;
    const drop = pattern[i]!;
    const landingSeconds = style.firstLandingSeconds + drop.landing * span;
    const sinceLanding = (age / tickRate - landingSeconds) * authoredCombatHz;
    if (sinceLanding < -drop.flight || sinceLanding >= drop.linger) continue;
    const x = drop.x * radius;
    const z = drop.z * radius;
    const progress = Math.min(1, (sinceLanding + drop.flight) / drop.flight);
    drops.push({
      /** Ticks since release, as the descending-arrow drawer expects. */
      age: sinceLanding + drop.flight,
      flight: drop.flight,
      linger: drop.linger,
      from: { x, y: style.groundHeightMetres + drop.height, z: z - drop.height * slope },
      end: { x, y: style.groundHeightMetres, z },
      progress,
      opacity: sinceLanding < 0 ? 1 : 1 - sinceLanding / drop.linger,
    });
  }
  return drops;
}
