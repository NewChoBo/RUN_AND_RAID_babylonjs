import {
  applyCrowdControl as applyControl,
  slow as controlSlow,
  type CrowdControlEffect,
  type CrowdControlState,
} from '../../combat/crowd-control.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { RAID_HZ, raidTicksAtRate } from '../raid-rules.ts';

export {
  actionLocked,
  activeSlow,
  advanceSilenceAndSlows,
  advanceStunAndStagger,
  blind,
  clearCrowdControl,
  silence,
  stagger,
  stun,
  taunt,
  type ActiveSlow,
  type CrowdControlEffect,
  type CrowdControlState as RaidControl,
} from '../../combat/crowd-control.ts';

const defaultSlowPercent = 45;
const staggerProtectionTicks = 24;

export const slow = (ticks: number, percent = defaultSlowPercent, delay = 0) =>
  controlSlow(ticks, percent, delay);

export function applyCrowdControl(
  target: CrowdControlState,
  effects: readonly CrowdControlEffect[],
  tick: number,
  source: number | null,
  tickRate = RAID_HZ,
) {
  const timed =
    tickRate === RAID_HZ
      ? effects
      : effects.map((effect) => ({
          ...effect,
          ticks: raidTicksAtRate(effect.ticks, tickRate),
          ...(effect.kind === CombatEffectKind.Slow && {
            delay: raidTicksAtRate(effect.delay, tickRate),
          }),
        }));
  applyControl(target, timed, tick, source, raidTicksAtRate(staggerProtectionTicks, tickRate));
}
