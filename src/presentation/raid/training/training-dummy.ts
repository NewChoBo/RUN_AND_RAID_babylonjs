import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';

/** How the practice dummy stands: its height, the box a cursor picks and how long it rocks. */
export const trainingDummy = {
  /** The height of everything over its head, above its feet. */
  barHeight: 2.58,
  box: { foot: 0, head: 2.355, halfWidth: 0.39, halfDepth: 0.39 },
  /** How long a hit rocks it, in seconds, and how far it leans at most, in radians. */
  rockSeconds: 0.32,
  rockLean: 0.19,
} as const;

const ink = {
  oak: '#70432d',
  straw: '#d3a151',
  linen: '#e4c894',
  paint: '#9a3627',
} as const;

/** Where the upper frame turns when the dummy rocks, above its feet. */
const pivot = 0.54;

/**
 * One turned piece of the dummy: a round post `across` metres wide (wide by deep) and `tall`
 * metres long, at `at` in the space of the part that holds it, standing upright before its own
 * `pitch` and `roll`. A post that tapers is drawn at the width of its middle.
 */
interface Piece {
  readonly at: Vec3;
  readonly across: readonly [number, number];
  readonly tall: number;
  readonly color: string;
  readonly pitch?: number;
  readonly roll?: number;
}
const post = (
  [x, y, z]: readonly [number, number, number],
  bottom: number,
  top: number,
  tall: number,
  color: string = ink.oak,
  turn: { pitch?: number; roll?: number } = {},
  deep = 1,
): Piece => {
  const across = (bottom + top) / 2;
  return { at: { x, y, z }, across: [across, across * deep], tall, color, ...turn };
};

/** The foot and the stake, which stay put when the dummy rocks. */
const base: readonly Piece[] = [
  post([0, 0.09, 0], 0.83, 0.52, 0.18),
  post([0, 0.75, 0], 0.17, 0.13, 1.48),
];

/** The straw body, the arms, the head and hat and the painted target, which rock on the stake. */
const frame: readonly Piece[] = [
  post([0, 0.94, 0], 0.18, 0.18, 1.53, ink.oak, { roll: Math.PI / 2 }),
  ...[-1, 1].flatMap((side) => [
    post([side * 0.59, 0.94, 0], 0.29, 0.23, 0.37, ink.straw, { roll: (side * Math.PI) / 2 }),
    post([side * 0.51, 0.94, 0], 0.26, 0.26, 0.07, ink.oak, { roll: Math.PI / 2 }),
  ]),
  post([0, 0.7, 0], 0.54, 0.69, 0.76, ink.straw, {}, 0.74),
  post([0, 1.34, 0], 0.34, 0.44, 0.4, ink.linen),
  post([0, 1.55, 0], 0.75, 0.64, 0.095, ink.straw),
  post([0, 1.69, 0], 0.46, 0.19, 0.21, ink.straw),
  ...[-1, 1].map((side) =>
    post([side * 0.085, 1.38, -0.19], 0.052, 0.052, 0.038, ink.oak, { pitch: Math.PI / 2 }),
  ),
  ...(
    [
      [0.5, -0.225, ink.paint],
      [0.34, -0.249, ink.linen],
      [0.18, -0.273, ink.paint],
    ] as const
  ).map(([wide, z, color]) => post([0, 0.73, z], wide, wide, 0.036, color, { pitch: Math.PI / 2 })),
];

/**
 * The practice dummy of the training ground: a stake in a round foot holding a straw body with
 * arms on a crossbar, a sack head with button eyes under a straw hat and a target painted on its
 * chest. A hit `secondsSinceHit` ago rocks its upper part on the stake, unless motion is reduced.
 */
export function trainingDummyDraws(
  point: CombatPoint,
  elevation: number,
  secondsSinceHit: number,
  reducedMotion: boolean,
): Draw[] {
  const phase = Math.min(1, Math.max(0, secondsSinceHit) / trainingDummy.rockSeconds);
  const lean = reducedMotion
    ? 0
    : trainingDummy.rockLean * Math.sin(phase * 2 * Math.PI) * (1 - phase);
  const [c, s] = [Math.cos(lean), Math.sin(lean)];
  const draw = ({ at, across, tall, color, pitch = 0, roll = 0 }: Piece, rocks: boolean): Draw => ({
    kind: 'shape',
    shape: 'cylinder',
    center: rocks
      ? {
          x: point.x + at.x,
          y: elevation + pivot + at.y * c - at.z * s,
          z: point.z + at.y * s + at.z * c,
        }
      : { x: point.x + at.x, y: elevation + at.y, z: point.z + at.z },
    size: { x: across[0], y: tall, z: across[1] },
    yaw: 0,
    pitch: pitch + (rocks ? lean : 0),
    roll,
    surface: 'lit',
    ink: { color, opacity: 1 },
  });
  return [...base.map((piece) => draw(piece, false)), ...frame.map((piece) => draw(piece, true))];
}
