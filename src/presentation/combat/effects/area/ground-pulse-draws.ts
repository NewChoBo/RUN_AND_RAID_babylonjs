import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { groundPulseLight } from '../action-effects.ts';
import { lightInk, lightSprite } from '../draw-kit.ts';
import { rangeLineMetres, ringBrushRoughness } from './area-impact-rim.ts';

/** How wide a pulse's ring is, as a share of its radius, when its style names no width. */
const ringBand = 0.014;

/**
 * A burst on the ground: its light spread over the blast, the brushed rings of its shockwave or,
 * without them, a brushed rim round its reach, its flash, the streaks thrown up off its rim, its
 * column of light and the sparks it throws. `rimColor` inks the rings a sample leaves uncoloured.
 */
export function groundPulseDraws(
  pulse: NonNullable<ReturnType<typeof groundPulseLight>>,
  x: number,
  floor: number,
  z: number,
  { radius, rimColor, rimOpacity }: { radius: number; rimColor: string; rimOpacity: number },
): Draw[] {
  const draws: Draw[] = [];
  if (pulse.opacity > 0 && pulse.diameter > 0)
    draws.push({
      kind: 'disc',
      center: { x, y: floor + 0.065, z },
      radius: pulse.diameter / 2,
      ink: lightInk(pulse, pulse.opacity),
    });
  for (const wave of pulse.rings ?? []) {
    const band = wave.thickness ?? ringBand;
    if (wave.opacity <= 0 || wave.radius <= 0) continue;
    draws.push({
      kind: 'ring',
      center: { x, y: floor + wave.height, z },
      radius: wave.radius * (1 - band / 2),
      thickness: band * wave.radius,
      ink: {
        color: wave.color ?? rimColor,
        opacity: Math.min(1, wave.opacity),
        roughness: ringBrushRoughness,
      },
    });
  }
  // A pulse without a shockwave marks its reach with a line, as wide whatever the reach.
  if (!pulse.rings && radius > 0 && rimOpacity > 0)
    draws.push({
      kind: 'ring',
      center: { x, y: floor + 0.1, z },
      radius: radius - rangeLineMetres / 2,
      thickness: rangeLineMetres,
      ink: { color: rimColor, opacity: rimOpacity, roughness: ringBrushRoughness },
    });
  const { flash, column } = pulse;
  if (flash)
    draws.push(
      ...lightSprite({ x, y: floor + flash.height, z }, flash.width, flash.opacity, flash, {
        rotation: flash.rotation,
      }),
    );
  if (pulse.streakColor) {
    const ink = {
      color: pulse.streakColor,
      pattern: pulse.streakPattern!,
      roughness: pulse.streakRoughness,
    };
    for (const line of pulse.streaks)
      draws.push(
        ...lightSprite(
          { x: x + line.x, y: floor + line.y, z: z + line.z },
          line.width,
          line.opacity,
          ink,
          {
            height: line.height,
          },
        ),
      );
  }
  if (column)
    draws.push(
      ...lightSprite({ x, y: floor + column.height / 2, z }, column.width, column.opacity, column, {
        height: column.height,
      }),
    );
  const particleInk = {
    color: pulse.particleColor,
    pattern: pulse.particlePattern,
    roughness: pulse.particleRoughness,
  };
  for (const particle of pulse.particles)
    draws.push(
      ...lightSprite(
        { x: x + particle.x, y: floor + particle.y, z: z + particle.z },
        particle.width,
        particle.opacity,
        particleInk,
      ),
    );
  return draws;
}
