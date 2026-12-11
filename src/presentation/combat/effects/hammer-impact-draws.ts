import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import {
  composeRotations,
  pitchRotation,
  rollRotation,
  yawRotation,
} from '../../rendering/turn.ts';
import { ringBrushRoughness } from './area/area-impact-rim.ts';
import type { sampleHammerImpact } from './burst-light.ts';
import { lightSprite, tiltedBand } from './draw-kit.ts';

const style = hammerFx.skills.r.hammerImpact;
/** How wide the shell's bands and the ground rings are, as a share of their radius. */
const band = 0.05;
/** How bright the middle of the shell is against its outline. */
const shellCore = 0.38;

/**
 * Where a thrown hammer lands: a golden shell that swells and fades round the struck point, bright
 * at its outline, with bands of light tilted round it as it turns and a flash at its heart; and on
 * the ground a brushed wave that runs out to the edge of the splash with a fainter one inside it.
 */
export function hammerImpactDraws(
  center: Vec3,
  floor: number,
  frame: NonNullable<ReturnType<typeof sampleHammerImpact>>,
): Draw[] {
  const draws: Draw[] = [];
  const { shellRadius, shellOpacity } = frame;
  if (shellOpacity > 0) {
    const ball = (scale: number) => ({ x: scale, y: scale, z: scale });
    draws.push(
      {
        kind: 'shape',
        shape: 'sphere',
        center,
        size: ball(2 * shellRadius),
        yaw: 0,
        surface: 'flat',
        ink: { color: style.shellColor, opacity: shellCore * shellOpacity, blend: 'add' },
      },
      {
        kind: 'shape',
        shape: 'sphere',
        center,
        size: ball(2 * shellRadius),
        yaw: 0,
        surface: 'shell',
        ink: { color: style.shellColor, opacity: shellOpacity, blend: 'add' },
      },
    );
    for (const ring of style.shellBands) {
      const radius = shellRadius * ring.scale;
      draws.push(
        ...tiltedBand(
          { x: center.x, y: center.y + ring.lift * shellRadius, z: center.z },
          radius,
          band * radius,
          composeRotations(
            yawRotation(frame.turn),
            pitchRotation(ring.pitch),
            rollRotation(ring.roll),
          ),
          { color: style.ringColor, opacity: shellOpacity },
        ),
      );
    }
  }
  draws.push(
    ...lightSprite(center, shellRadius * 2.45, frame.flashOpacity, {
      color: style.flashColor,
      pattern: 'haze',
    }),
  );
  // The wave under the hammer is an effect, not a range line: it keeps its weight.
  for (const [radius, y, opacity] of [
    [frame.radius, 0.1, frame.groundOpacity],
    [frame.innerRadius, 0.13, frame.innerOpacity],
  ] as const)
    if (radius > 0 && opacity > 0)
      draws.push({
        kind: 'ring',
        center: { x: center.x, y: floor + y, z: center.z },
        radius: radius * (1 - band / 2),
        thickness: band * radius,
        ink: {
          color: style.ringColor,
          opacity: Math.min(1, opacity),
          roughness: ringBrushRoughness,
        },
      });
  return draws;
}
