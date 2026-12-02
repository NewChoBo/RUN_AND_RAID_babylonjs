import { wagonCenter, wagonContact, wagonTarget } from '#game/raid/arena/wagon.ts';
import {
  raidGroundPointAfter,
  raidRunnerPositionAfter,
} from '#game/raid/movement/runner-motion.ts';
import {
  createFxHomingSampler,
  type FxActorPosition,
  type FxObjectiveContact,
} from '../../../../presentation/combat/effect-space.ts';
import { raidVisualRunnerPosition } from './arena/raid-ending-view.ts';

const dashPosition: FxActorPosition = (runner, ticks) => raidRunnerPositionAfter(runner, ticks);
const objectiveContact: FxObjectiveContact = (target, from, tick) =>
  target === wagonTarget.id ? wagonContact(from, tick) : undefined;

export const raidEffectSpace = {
  groundPointAfter: raidGroundPointAfter,
  actorPosition: raidVisualRunnerPosition,
  dashPosition,
  objectiveContact,
  homing: createFxHomingSampler(dashPosition, (target, point, tick) =>
    target === wagonTarget.id
      ? { ...wagonTarget.aimPoint(point, tick), height: wagonTarget.aimHeight(tick) }
      : undefined,
  ),
  objectiveMark: (target: string | number, tick: number) =>
    target === wagonTarget.id ? { ...wagonCenter(tick), height: 4.3 } : undefined,
};
