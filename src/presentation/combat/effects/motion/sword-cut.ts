import type { TrailDraw, TrailRow } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import {
  composeRotations,
  pitchRotation,
  rollRotation,
  rotatePoint,
  yawRotation,
} from '../../../rendering/turn.ts';

/** How long a cut sweeps, in ticks of the action. */
export const swordCutTicks = 12;
/** The colour of the cut behind its white edge. */
export const swordCutColor = '#ffcf7a';
/** How far the cut stands above the feet of whoever swings. */
export const swordCutHeight = 0.85;

const steps = 24;
// Across the blade: the fading wake runs from the back edge to here, and the white edge from here.
const ridge = 0.78;
const edgeOpacity = 0.93;
const span = { x: 1.6, z: 2.5 };

/**
 * A bowed blade of light swept across in front of whoever swings a weapon that leaves no trail: a
 * translucent wake behind a white leading edge. It turns `facing` from +Z towards +X and sweeps
 * towards `direction` (1 or -1) as `phase` runs from 0 to 1, fading as it goes. Nothing outside
 * that phase.
 */
export function swordCutDraws(
  center: Vec3,
  facing: number,
  direction: number,
  phase: number,
): TrailDraw[] {
  if (!(phase >= 0 && phase < 1)) return [];
  const alpha = Math.max(0, 1 - phase * phase);
  const rotation = composeRotations(
    yawRotation(facing + direction * (phase - 0.5) * 2.8),
    pitchRotation(0.16),
    rollRotation(direction * 0.28),
  );
  const at = (x: number, across: number) => {
    const width = 1 - x * x;
    const p = rotatePoint(rotation, { x: x * span.x, y: 0, z: width * (across - 0.3) * span.z });
    return { x: center.x + p.x, y: center.y + p.y, z: center.z + p.z };
  };
  const strip = (from: number, to: number) => {
    const rows: TrailRow[] = [];
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * 2 - 1;
      rows.push({ inner: at(x, from), outer: at(x, to), alpha, along: i / steps });
    }
    return rows;
  };
  return [
    {
      kind: 'trail',
      rows: strip(0, ridge),
      innerColor: swordCutColor,
      outerColor: swordCutColor,
      innerOpacity: 0,
      outerOpacity: edgeOpacity,
      roughness: 0,
    },
    {
      kind: 'trail',
      rows: strip(ridge, 1),
      innerColor: swordCutColor,
      outerColor: '#ffffff',
      innerOpacity: edgeOpacity,
      outerOpacity: edgeOpacity,
      roughness: 0,
    },
  ];
}
