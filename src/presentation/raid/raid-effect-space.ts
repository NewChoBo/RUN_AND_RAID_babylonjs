import { wagonCenter, wagonContact, wagonTarget } from '#game/raid/arena/wagon.ts';
import {
  raidGroundPointAfter,
  raidRunnerPositionAfter,
} from '#game/raid/movement/runner-motion.ts';
import { WAGON_BODY } from '#game/structures/wagon.ts';
import {
  createFxHomingSampler,
  type FxActorPosition,
  type FxObjectiveBodyOf,
  type FxObjectiveContact,
} from '../combat/effects/effect-space.ts';
import { fxObjectiveBody } from '../combat/effects/body-scale.ts';
import { raidVisualRunnerPosition } from './raid-ending-view.ts';

const dashPosition: FxActorPosition = (runner, ticks) => raidRunnerPositionAfter(runner, ticks);
const objectiveContact: FxObjectiveContact = (target, from, tick) =>
  target === wagonTarget.id ? wagonContact(from, tick) : undefined;

// A burn on the wagon is drawn around the wagon and its rider, from the ground up.
const wagonBody = fxObjectiveBody({
  radius: Math.min(WAGON_BODY.halfWidth, WAGON_BODY.halfDepth),
  height: WAGON_BODY.height,
});
const objectiveBody: FxObjectiveBodyOf = (target) =>
  target === wagonTarget.id ? wagonBody : undefined;

export const raidEffectSpace = {
  groundPointAfter: raidGroundPointAfter,
  actorPosition: raidVisualRunnerPosition,
  dashPosition,
  objectiveContact,
  objectiveBody,
  homing: createFxHomingSampler(dashPosition, (target, point, tick) =>
    target === wagonTarget.id
      ? { ...wagonTarget.aimPoint(point, tick), height: wagonTarget.aimHeight(tick) }
      : undefined,
  ),
  objectiveMark: (target: string | number, tick: number) =>
    target === wagonTarget.id ? { ...wagonCenter(tick), height: 4.3 } : undefined,
};
