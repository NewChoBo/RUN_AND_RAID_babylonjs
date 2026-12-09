import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { heroDefinition } from '#game/heroes/hero-catalog.ts';

const height = 0.07;
const border = 0.012;
const gap = 0.04;
const trackColor = '#262626';
const fillColor = '#ffffff';

/**
 * How full a combatant's jet is, from 0 to 1, read against its hero's jump. Undefined for a hero
 * without a jet.
 */
export function jetFuelShare(combatant: Pick<CombatantView, 'hero' | 'jetFuel'>) {
  if (combatant.jetFuel === undefined) return undefined;
  const capacity = heroDefinition(combatant.hero).jump?.jet?.capacity;
  return capacity ? combatant.jetFuel / capacity : undefined;
}

/** How far a gauge's centre is above the centre of the health bar it sits on. */
export const fuelGaugeLift = (barThickness: number) => (barThickness + height) / 2 + gap;

/**
 * A thin meter over a health bar, such as jet fuel. `bar` is the centre of the health bar; the
 * gauge faces the camera with it.
 */
export function fuelGaugeDraws(
  bar: Vec3,
  barWidth: number,
  barThickness: number,
  fraction: number,
  { eye, look }: CameraPose,
): Draw[] {
  const length = Math.hypot(look.x - eye.x, look.y - eye.y, look.z - eye.z) || 1;
  const forward = {
    x: (look.x - eye.x) / length,
    y: (look.y - eye.y) / length,
    z: (look.z - eye.z) / length,
  };
  // Game space keeps +X right, +Y up and +Z forward, so right = up × forward.
  const span = Math.hypot(forward.z, forward.x) || 1;
  const right = { x: forward.z / span, y: 0, z: -forward.x / span };
  const up = {
    x: forward.y * right.z - forward.z * right.y,
    y: forward.z * right.x - forward.x * right.z,
    z: forward.x * right.y - forward.y * right.x,
  };
  const lift = fuelGaugeLift(barThickness);
  const centre = { x: bar.x + up.x * lift, y: bar.y + up.y * lift, z: bar.z + up.z * lift };
  const draws: Draw[] = [
    {
      kind: 'sprite',
      center: centre,
      width: barWidth,
      height,
      rotation: 0,
      ink: { color: trackColor, opacity: 1 },
    },
  ];
  const filled = Math.min(1, Math.max(0, fraction));
  if (filled <= 0) return draws;
  const innerWidth = barWidth - 2 * border;
  const aside = ((filled - 1) * innerWidth) / 2;
  // The fill lies just in front of its track.
  const toward = 0.004;
  draws.push({
    kind: 'sprite',
    center: {
      x: centre.x + right.x * aside - forward.x * toward,
      y: centre.y + right.y * aside - forward.y * toward,
      z: centre.z + right.z * aside - forward.z * toward,
    },
    width: innerWidth * filled,
    height: height - 2 * border,
    rotation: 0,
    ink: { color: fillColor, opacity: 1 },
  });
  return draws;
}
