import type { Draw, TrailRow } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import { flatFxGround, type FxGround, type FxActorPosition } from '../effect-space.ts';
import { flashOut } from '@run-and-raid/engine-core/runtime/envelope.ts';

const interpolate = ([start, end]: readonly [number, number], progress: number) =>
  start + (end - start) * progress;

export function sampleChargeWind(
  view: CombatView,
  cue: CombatAction,
  subtick: number,
  reducedMotion: boolean,
  actorPosition: FxActorPosition,
  groundAt: FxGround = flatFxGround,
) {
  const style = skillFx(cue.skillId)?.chargeWind;
  const combatant = view.combatants[cue.slot];
  const now = view.tick + subtick;
  const releaseTick = cue.releaseTick;
  if (
    !style ||
    !combatant ||
    releaseTick === undefined ||
    releaseTick <= cue.tick ||
    now < cue.tick ||
    now >= (cue.cancelledAt ?? Infinity)
  )
    return;

  const released = now >= releaseTick;
  const wind = style.wind;
  const releaseAge = wind ? (now - releaseTick) / combatant.tickRate / wind.releaseSeconds : 1;
  const launch = cue.flightTrace;
  if (released ? !launch || releaseAge >= 1 : combatant.respawn) return;
  const progress = (now - cue.tick) / (releaseTick - cue.tick);
  const start = style.coreStartsAt ?? 0;
  const coreProgress = Math.max(0, (progress - start) / (1 - start));
  const center = released && launch ? launch.from : actorPosition(combatant, subtick, false);
  const direction = cue.facing ?? Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z);
  const eased = 1 - (1 - Math.max(0, releaseAge)) ** 3;
  const ring = !reducedMotion && wind;
  const radius = ring
    ? released
      ? interpolate(ring.releaseRadius, eased)
      : interpolate(ring.gatherRadius, progress)
    : 0;
  const opacity = released ? flashOut(releaseAge, 1.6) : 0.18 + 0.72 * progress;
  return {
    core:
      released || progress < start
        ? undefined
        : {
            x: center.x + Math.sin(direction) * style.coreOffset,
            y: feetHeight(combatant, subtick) + style.coreHeight,
            z: center.z + Math.cos(direction) * style.coreOffset,
            width: interpolate(style.coreWidth, coreProgress ** 2),
            opacity: 0.18 + 0.72 * coreProgress,
            color: style.coreColor,
          },
    wind: ring
      ? {
          color: ring.color,
          arcs: ring.arcs.map((arc) => ({
            x: center.x,
            y:
              (released ? groundAt(center.x, center.z) : combatant.floor) +
              arc.height +
              (released ? eased * 0.36 : (1 - progress) * 0.28),
            z: center.z,
            radius: radius * arc.radius,
            angle: arc.phase + direction + Math.PI * 2 * ring.turns * Math.min(progress, 1),
            opacity,
          })),
        }
      : undefined,
  };
}

/** How many cross-sections an arc of wind is drawn with. */
const arcSections = 24;
/** How far round an arc of wind runs, in radians. */
const arcSweep = 2.55;
/** The edges across an arc, out from its middle line, and how much shows on each. */
const arcEdges = [
  [-0.17, 0],
  [0, 1],
  [0.1, 0],
] as const;

/**
 * What a charging skill gathers: a glint growing in front of its caster, and arcs of wind that
 * wind in round it and blow out when it lets go. Each arc is two strips of its colour, clear at
 * both edges and brightest along its middle, and fading toward both ends.
 */
export function chargeWindDraws(frame: ReturnType<typeof sampleChargeWind>): Draw[] {
  if (!frame) return [];
  const draws: Draw[] = [];
  const { core, wind } = frame;
  if (core && core.opacity > 0 && core.width > 0)
    draws.push({
      kind: 'sprite',
      center: { x: core.x, y: core.y, z: core.z },
      width: core.width,
      height: core.width,
      rotation: 0,
      ink: {
        color: core.color,
        opacity: Math.min(1, core.opacity),
        pattern: 'glint',
        blend: 'add',
      },
    });
  for (const arc of wind?.arcs ?? []) {
    if (arc.opacity <= 0 || arc.radius <= 0) continue;
    const [cos, sin] = [Math.cos(arc.angle), Math.sin(arc.angle)];
    const place = (x: number, y: number, z: number): Vec3 => ({
      x: arc.x + x * cos + z * sin,
      y: arc.y + y,
      z: arc.z - x * sin + z * cos,
    });
    for (let edge = 1; edge < arcEdges.length; edge++) {
      const [innerEdge, innerAlpha] = arcEdges[edge - 1]!;
      const [outerEdge, outerAlpha] = arcEdges[edge]!;
      const rows: TrailRow[] = [];
      for (let index = 0; index <= arcSections; index++) {
        const progress = index / arcSections;
        const angle = arcSweep * progress;
        const bulge = Math.sin(Math.PI * progress);
        const at = (offset: number) => {
          const radius = arc.radius * (1 - progress * 0.19 + offset * bulge);
          return place(Math.cos(angle) * radius, bulge * 0.09, Math.sin(angle) * radius);
        };
        rows.push({ inner: at(innerEdge), outer: at(outerEdge), alpha: bulge, along: progress });
      }
      draws.push({
        kind: 'trail',
        rows,
        innerColor: wind!.color,
        outerColor: wind!.color,
        innerOpacity: innerAlpha * Math.min(1, arc.opacity),
        outerOpacity: outerAlpha * Math.min(1, arc.opacity),
        roughness: 0,
      });
    }
  }
  return draws;
}
