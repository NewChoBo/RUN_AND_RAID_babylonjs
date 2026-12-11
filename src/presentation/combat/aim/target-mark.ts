import type { CombatAim } from '#game/combat/combat-state.ts';
import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { aimGuideStyle } from './aim-guide.ts';

/** The body an aim has picked: where its feet are drawn and how high its health bar stands. */
export interface MarkedBody {
  readonly position: Vec3;
  /** Metres from the feet to the top of what is drawn over the head. */
  readonly top: number;
}

const mark = {
  /** The ring at the feet, wider than the team ring so it reads at a glance. */
  ring: { radius: 0.62, thickness: 0.1, height: 0.07 },
  /** The arrow over the head: its half width, its depth, how far above the top and how thick. */
  arrow: { halfWidth: 0.26, depth: 0.24, lift: 0.34, width: 0.085 },
  /** How far the arrow bobs, and how many times a second. */
  bob: { metres: 0.09, hertz: 1.6 },
  /** The ring breathes this much of its radius. */
  pulse: 0.08,
} as const;

/**
 * What marks the body an aim is on: a thick ring at its feet and an arrow pointing down at it from
 * over its health bar, in the colour of the aim guide. `seconds` drives the bob and the pulse;
 * with `reducedMotion` they hold still. `camera` turns the arrow to face the view.
 */
export function aimTargetMarkDraws(
  aim: CombatAim,
  body: MarkedBody,
  camera: CameraPose,
  seconds: number,
  reducedMotion: boolean,
): Draw[] {
  const { color } = aimGuideStyle(aim);
  const ink = { color, opacity: 1 };
  const wave = reducedMotion ? 0 : Math.sin(seconds * mark.bob.hertz * 2 * Math.PI);
  const { position } = body;
  const ring = mark.ring.radius * (1 + mark.pulse * wave);
  // The view's right on the ground; the arrow stands across it.
  const fx = camera.look.x - camera.eye.x;
  const fz = camera.look.z - camera.eye.z;
  const length = Math.hypot(fx, fz) || 1;
  const right = { x: fz / length, z: -fx / length };
  const tipY = position.y + body.top + mark.arrow.lift + mark.bob.metres * wave;
  const tip = { x: position.x, y: tipY, z: position.z };
  const arm = (side: 1 | -1): Vec3 => ({
    x: position.x + side * right.x * mark.arrow.halfWidth,
    y: tipY + mark.arrow.depth,
    z: position.z + side * right.z * mark.arrow.halfWidth,
  });
  return [
    {
      kind: 'ring',
      center: { x: position.x, y: position.y + mark.ring.height, z: position.z },
      radius: ring,
      thickness: mark.ring.thickness,
      ink,
    },
    { kind: 'beam', from: arm(-1), to: tip, width: mark.arrow.width, ink },
    { kind: 'beam', from: arm(1), to: tip, width: mark.arrow.width, ink },
  ];
}

/** The combatant an aim is on, if it names one. */
export function aimedCombatant(aim: CombatAim | null | undefined): number | undefined {
  return typeof aim?.target === 'number' ? aim.target : undefined;
}
