import assert from 'node:assert/strict';
import test from 'node:test';
import {
  combatAirMovementAt,
  combatantHeight,
  combatJumpApexMetres,
} from '../../../src/game/combat/combatant-height.ts';
import { standardJumpTicks } from '../../../src/game/combat/movement/air-timing.ts';
import { applyForcedMotion } from '../../../src/game/combat/movement/forced-motion.ts';
import { hammerTuning } from '../../../src/game/heroes/hammer/tuning.ts';

const body = (extra = {}) => ({
  tickRate: 30,
  jumping: 0,
  launchDuration: 0,
  heroView: {},
  dash: null,
  leap: null,
  air: null,
  x: 0,
  z: 0,
  ...extra,
});

function knockUp(apexMetres, extra) {
  const r = body(extra);
  applyForcedMotion(r, body(), { kind: 'knockUp', apexMetres }, (point) => point);
  return r;
}

/** Heights of a launched body, tick by tick, until it lands. */
function arc(r) {
  const heights = [];
  while (r.jumping > 0) {
    heights.push(combatantHeight(r));
    r.jumping--;
  }
  heights.push(combatantHeight(r));
  return heights;
}

test('a knock-up rises to its apex and falls back under the jump’s gravity', () => {
  const heights = arc(knockUp(0.5));
  assert.equal(heights[0], 0);
  assert.ok(Math.abs(Math.max(...heights) - 0.5) < 0.05, String(Math.max(...heights)));
  assert.equal(heights.at(-1), 0);
  // Rising and falling take the same time, as they do under gravity.
  const peak = heights.indexOf(Math.max(...heights));
  assert.ok(Math.abs(peak - (heights.length - 1) / 2) <= 1);
});

test('a lower throw comes down sooner; one as high as a jump lasts a jump', () => {
  const hop = knockUp(0.5).launchDuration;
  const full = knockUp(undefined).launchDuration;
  assert.equal(full, standardJumpTicks(30));
  // Time in the air grows with the square root of the height.
  const expected = full * Math.sqrt(0.5 / combatJumpApexMetres);
  assert.ok(Math.abs(hop - expected) <= 1, `${hop} vs ${expected}`);
  assert.ok(hop < 12);
});

test('a body hit in the air is thrown up from there and falls the whole way down', () => {
  const grounded = knockUp(0.5).launchDuration;
  const air = combatAirMovementAt(30);
  const flying = body({ air: { height: 1, speed: 0, elapsed: 0, second: false, thrust: false } });
  flying.jumping = 10;
  const r = knockUp(0.5, flying);
  const heights = arc(r);
  assert.equal(heights[0], 1);
  assert.ok(Math.max(...heights) > 1.45);
  assert.equal(heights.at(-1), 0);
  assert.ok(heights.length - 1 > grounded);
  assert.ok(air.launch(1, 0.5).ticks > grounded);
});

test('Hammer W only bounces its targets: a short hop, not a jump', () => {
  assert.ok(hammerTuning.w.knockUpApexMetres < 1);
  assert.equal(hammerTuning.w.knockUpTicks, undefined);
});
