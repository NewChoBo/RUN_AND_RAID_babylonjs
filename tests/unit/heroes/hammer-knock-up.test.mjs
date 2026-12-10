import assert from 'node:assert/strict';
import test from 'node:test';
import {
  combatantHeight,
  combatJumpApexMetres,
} from '../../../src/game/combat/combatant-height.ts';
import { hammerTuning } from '../../../src/game/heroes/hammer/tuning.ts';

const launched = (extra) => ({
  tickRate: 30,
  jumping: 15,
  launchDuration: 30,
  launchFromHeight: 0,
  heroView: {},
  dash: null,
  leap: null,
  air: null,
  ...extra,
});

test('a knock-up throws as high as its apex, and as high as a jump without one', () => {
  assert.ok(Math.abs(combatantHeight(launched({ launchApex: 0.5 })) - 0.5) < 1e-9);
  assert.ok(Math.abs(combatantHeight(launched({})) - combatJumpApexMetres) < 1e-9);
  // It starts where it was hit and lands on the ground.
  assert.equal(combatantHeight(launched({ launchApex: 0.5, jumping: 30, launchFromHeight: 1 })), 1);
  assert.equal(combatantHeight(launched({ launchApex: 0.5, jumping: 0 })), 0);
});

test('Hammer W only bounces its targets: a short hop for the full second of the guide', () => {
  assert.equal(hammerTuning.w.knockUpTicks, 30);
  assert.ok(hammerTuning.w.knockUpApexMetres < 1);
});
