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
