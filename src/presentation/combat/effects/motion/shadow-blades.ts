import type { PolylineDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { DashBladesStyle } from '#content/combat/hero-fx/types.ts';
import {
  composeRotations,
  rollRotation,
  rotatePoint,
  yawRotation,
} from '../../../rendering/turn.ts';

/** How many cross-sections a crescent is drawn with. */
const sections = 24;
/** How far round a crescent runs, in radians. */
const sweep = 1.55 * Math.PI;
/** How wide a crescent is at its middle, in metres before it widens. */
const width = 0.32;

/**
 * The crescents of shadow a dash cuts round its hero, `age` ticks into it. Each is a flat ribbon,
 * widest in the middle and pointed at both ends, on the inside of its radius; it leans on its own
 * tilt, swings across in front of the hero, grows a little and fades as it goes.
 */
export function shadowBladeDraws(
  style: DashBladesStyle,
  feet: Vec3,
  heading: number,
  age: number,
): PolylineDraw[] {
  const draws: PolylineDraw[] = [];
  const center = { x: feet.x, y: feet.y + style.height, z: feet.z };
  for (const { start, ticks, tilt, radius, color } of style.arcs) {
    const t = (age - start) / ticks;
    if (t < 0 || t >= 1) continue;
    const opacity = Math.min(1, 0.25 + 5 * t, (1 - t) * 3);
    if (opacity <= 0) continue;
    const scale = 0.82 + t * 0.24;
    const turn = composeRotations(
      yawRotation(heading),
      yawRotation(Math.sign(tilt) * (t - 0.5) * Math.PI * 1.3),
      rollRotation(tilt),
    );
    const points: Vec3[] = [];
    const offsets: Vec3[] = [];
    for (let index = 0; index <= sections; index++) {
      const along = index / sections;
      const angle = (along - 0.5) * sweep;
      const band = width * Math.sin(Math.PI * along);
      const out = rotatePoint(turn, { x: Math.sin(angle), y: 0, z: Math.cos(angle) });
      const middle = (radius - band / 2) * scale;
      points.push({
        x: center.x + out.x * middle,
        y: center.y + out.y * middle,
        z: center.z + out.z * middle,
      });
      const half = (band / 2) * scale;
      offsets.push({ x: out.x * half, y: out.y * half, z: out.z * half });
    }
    draws.push({
      kind: 'polyline',
      points,
      offsets,
      closed: false,
      width: 0,
      ink: { color, opacity },
    });
  }
  return draws;
}
