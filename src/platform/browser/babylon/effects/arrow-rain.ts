import { Vector3, type Scene, type StandardMaterial } from '@babylonjs/core';
import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { arrowRainLayouts } from '#presentation/combat/arrow-rain-pattern.ts';
import { createDescendingArrows } from './descending-arrows.ts';

const style = longshotFx.skills.w.arrowRain;

const slope = Math.tan(style.angle);

/** The rain is sampled from match time independently of damage pulses. */
export function createArrowRain(scene: Scene, ink: StandardMaterial, glow: StandardMaterial) {
  const arrows = createDescendingArrows(scene, ink, glow, {
    name: 'falling arrow',
    wakeSamples: 1,
  });
  const from = new Vector3();
  const end = new Vector3();

  return {
    hide: arrows.end,
    draw(
      center: Readonly<{ x: number; z: number }>,
      radius: number,
      age: number,
      duration: number,
      castId: number,
      reducedMotion = false,
      tickRate = authoredCombatHz,
    ) {
      const pattern = arrowRainLayouts[castId % arrowRainLayouts.length]!;
      const span = Math.max(
        0,
        duration / tickRate - style.firstLandingSeconds - style.lastLandingLeadSeconds,
      );
      for (let i = 0; i < pattern.length; i++) {
        if (reducedMotion && i % 2 === 1) continue;
        const drop = pattern[i]!;
        const landingSeconds = style.firstLandingSeconds + drop.landing * span;
        const sinceLanding = (age / tickRate - landingSeconds) * authoredCombatHz;
        if (sinceLanding < -drop.flight || sinceLanding >= drop.linger) continue;
        const x = center.x + drop.x * radius;
        const z = center.z + drop.z * radius;
        from.set(x, style.groundHeightMetres + drop.height, z - drop.height * slope);
        end.set(x, style.groundHeightMetres, z);
        arrows.draw(sinceLanding + drop.flight, from, end, drop, reducedMotion);
      }
      arrows.end();
    },
  };
}
