import type { SkillFxProfile } from '#content/combat/hero-fx/types.ts';
import type { AirArrow } from '#game/heroes/hero-definition.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { rollingShot } from '#game/heroes/longshot/tuning.ts';
import { fadeOut } from '@run-and-raid/engine-core/runtime/envelope.ts';

import { flatFxGround, type FxGround } from '../effect-space.ts';

type AirVolleyStyle = NonNullable<SkillFxProfile['airVolley']>;
type GroundPointAfter = (point: CombatPoint, ticks: number, tickRate?: number) => CombatPoint;

/** Beam lights are this tall, so a long drop is several overlapping lights instead of one stretch. */
const beamStep = 0.9;
const groundHeight = 0.06;

/**
 * Where one Rolling Shot arrow flies from and lands, in game space.
 * The landing patch moves with the road. `launch` replaces the release point when a renderer
 * can read the bow bone on the release frame.
 */
export function airArrowPath(
  shot: AirArrow,
  age: number,
  groundTick: number,
  groundPointAfter: GroundPointAfter,
  tickRate: number,
  launch?: Vec3,
  groundAt: FxGround = flatFxGround,
) {
  const flight = rollingShot.arrowFlightTicks;
  const ground = groundPointAfter(
    shot,
    Math.max(0, groundTick - shot.tick) + Math.max(0, flight - age),
    tickRate,
  );
  const impact = groundPointAfter(shot, flight, tickRate);
  return {
    from: launch ?? { x: shot.x, y: groundAt(shot.x, shot.z) + shot.height, z: shot.z },
    end: { x: ground.x, y: groundAt(ground.x, ground.z) + groundHeight, z: ground.z },
    impact: { x: impact.x, y: groundAt(impact.x, impact.z) + groundHeight, z: impact.z },
  };
}

const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

/**
 * One Rolling Shot arrow, sampled in simulation ticks since it left the bow.
 * The beam joins the bow to the arrow while it flies, then stays on the road and thins out.
 * The splash and glow start on the tick the arrow lands, which is also its damage tick.
 * All positions are game space, so both renderers only draw the returned lights.
 */
export function sampleAirVolleyArrow(
  style: AirVolleyStyle,
  age: number,
  path: { from: Vec3; end: Vec3 },
  reducedMotion: boolean,
) {
  const flightTicks = rollingShot.arrowFlightTicks;
  const lingerTicks = rollingShot.plantedArrowTicks;
  const planted = age - flightTicks;
  if (age < 0 || planted >= lingerTicks) return;
  const { beam, splay, glow } = style;
  const { from, end } = path;
  const reach = Math.min(1, age / flightTicks);
  const tip = lerp(from, end, reach);
  const beamFade = planted < 0 ? 1 : Math.max(0, 1 - planted / beam.lingerTicks);
  const length = Math.hypot(tip.x - from.x, tip.y - from.y, tip.z - from.z);
  const steps = Math.max(1, Math.ceil(length / beamStep));
  const beamLights =
    beamFade > 0 && !reducedMotion
      ? Array.from({ length: steps }, (_, index) => ({
          ...lerp(from, tip, (index + 0.5) / steps),
          width: beam.width * (planted < 0 ? 1 : 0.55 + 0.45 * beamFade),
          height: (length / steps) * 1.6,
          opacity: beam.opacity * beamFade ** 1.3,
        }))
      : [];
  const blades =
    reducedMotion || planted < 0 || planted >= splay.ticks
      ? []
      : Array.from({ length: splay.blades }, (_, index) => {
          const side = splay.blades > 1 ? index / (splay.blades - 1) - 0.5 : 0;
          const tilt = side * 2 * splay.spread;
          const [low, high] = splay.height;
          const height =
            (low + (high - low) * (1 - Math.abs(side) * 1.4)) * Math.min(1, (planted + 1) / 2);
          // Each blade leans outward from the arrow: its centre sits half its length along the lean.
          return {
            x: end.x + Math.sin(tilt) * height * 0.5,
            y: end.y + Math.cos(tilt) * height * 0.5,
            z: end.z,
            width: splay.width,
            height,
            rotation: -tilt,
            opacity: splay.opacity * fadeOut(planted / splay.ticks),
          };
        });
  const glowLight =
    planted >= 0 && planted < glow.ticks
      ? {
          x: end.x,
          y: end.y + 0.1,
          z: end.z,
          width: reducedMotion
            ? glow.width[0]
            : glow.width[0] + (glow.width[1] - glow.width[0]) * (planted / glow.ticks),
          opacity: glow.opacity * fadeOut(planted / glow.ticks),
        }
      : undefined;
  return {
    arrow: { ...tip, opacity: planted < 0 ? 1 : 1 - planted / lingerTicks },
    beam: beamLights,
    beamInk: beam,
    blades,
    splayInk: splay,
    glow: glowLight,
    glowInk: glow,
  };
}
