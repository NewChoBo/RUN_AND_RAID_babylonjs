import { chargeWindStyles } from '#content/combat/fx-palette.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import type { FxActorPosition } from './effect-space.ts';

const interpolate = ([start, end]: readonly [number, number], progress: number) =>
  start + (end - start) * progress;

export function sampleChargeWind(
  view: CombatView,
  cue: CombatAction,
  subtick: number,
  reducedMotion: boolean,
  actorPosition: FxActorPosition,
) {
  const style = cue.skillId && chargeWindStyles[cue.skillId];
  const runner = view.runners[cue.slot];
  const now = view.tick + subtick;
  const releaseTick = cue.releaseTick;
  if (
    !style ||
    !runner ||
    releaseTick === undefined ||
    releaseTick <= cue.tick ||
    now < cue.tick ||
    now >= (cue.cancelledAt ?? Infinity)
  )
    return;

  const released = now >= releaseTick;
  const releaseAge = (now - releaseTick) / runner.tickRate / style.releaseSeconds;
  const launch = cue.flightTrace;
  if (released ? !launch || releaseAge >= 1 : runner.respawn) return;
  const progress = (now - cue.tick) / (releaseTick - cue.tick);
  const center = released && launch ? launch.from : actorPosition(runner, subtick, false);
  const direction = cue.facing ?? Math.atan2(cue.to.x - cue.from.x, cue.to.z - cue.from.z);
  const eased = 1 - (1 - Math.max(0, releaseAge)) ** 3;
  const radius = released
    ? interpolate(style.releaseRadius, eased)
    : interpolate(style.gatherRadius, progress);
  const opacity = released ? (1 - releaseAge) ** 1.6 : 0.18 + 0.72 * progress;
  return {
    core: released
      ? undefined
      : {
          x: center.x + Math.sin(direction) * style.coreOffset,
          y: combatantHeight(runner, subtick) + style.coreHeight,
          z: center.z + Math.cos(direction) * style.coreOffset,
          width: interpolate(style.coreWidth, progress ** 2),
          opacity,
          color: style.coreColor,
        },
    color: style.color,
    arcs: reducedMotion
      ? []
      : style.arcs.map((arc) => ({
          x: center.x,
          y: arc.height + (released ? eased * 0.36 : (1 - progress) * 0.28),
          z: center.z,
          radius: radius * arc.radius,
          angle: arc.phase + direction + Math.PI * 2 * style.turns * Math.min(progress, 1),
          opacity,
        })),
  };
}
