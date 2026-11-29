import {
  applyCrowdControl as applyControl,
  slow as controlSlow,
  type CrowdControlEffect,
  type CrowdControlState,
} from '../../combat/crowd-control.ts';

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
) {
  applyControl(target, effects, tick, source, staggerProtectionTicks);
}
