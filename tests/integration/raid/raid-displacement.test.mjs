import assert from 'node:assert/strict';
import test from 'node:test';
import { RAID_IMPACT_FEEDBACK } from '../../../src/content/raid/battle/impact-feedback.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { raidCorpsePose } from '../../../src/game/raid/movement/runner-motion.ts';
import { raidVisualRunnerPosition } from '#presentation/raid/raid-ending-view.ts';

function prepare() {
  const match = new RaidMatch(['magnus', 'magnus', 'froze', 'alice']);
  for (const r of match.combatants)
    Object.assign(r, { x: 0, z: 0, basic: 10000, brake: 0.4, appliedBrake: 0.4 });
  // Magnus's shove reaches 1.5 m.
  match.combatants[2].z = 1.5;
  match.combatants[1].z = 3;
  return match;
}

test('a target blinking mid-rush does not teleport Drizz off his dash path', () => {
  const match = new RaidMatch(['drizz', 'alice', 'froze', 'jade']);
  const [drizz, alice, froze, jade] = match.combatants;
  for (const r of match.combatants)
    Object.assign(r, { x: 0, z: 0, basic: 10000, brake: 0.4, appliedBrake: 0.4 });
  Object.assign(alice, { x: -6, z: 5 });
  froze.z = 5;
  Object.assign(jade, { x: 5, z: 7 });
  drizz.rage = 100;
  assert.ok(match.cast(0, 3, { dx: 0, dz: 1 }));
  while (!drizz.dash && match.tick < 30) match.step();
  assert.ok(drizz.dash);
  for (let i = 0; i < 3; i++) match.step();
  const before = raidVisualRunnerPosition(drizz, 0, false);
  const end = raidVisualRunnerPosition(drizz, drizz.dash.ticks - drizz.dash.elapsed, false);
  assert.ok(match.cast(2, 1, 3));
  assert.deepEqual(raidVisualRunnerPosition(drizz, 0, false), before);
  while (drizz.dash) match.step();
  assert.deepEqual({ x: drizz.x, z: drizz.z }, end);
});

test('shielded pushes keep the body continuous on a second hit and settle at the combat position', () => {
  const m = prepare(),
    target = m.combatants[2];
  target.barrier = { amount: 100, until: 100 };
  assert.ok(m.cast(0, 0));
  m.step();
  const contact = m.healthChanges.find((hit) => hit.target === target.slot);
  assert.equal(contact?.amount, 0);
  assert.ok(contact.absorbed > 0);
  assert.equal(target.z, 4);
  assert.equal(target.displacement.from, 0);
  assert.equal(raidVisualRunnerPosition(target, 0, false).z, 1.5);
  const next = raidVisualRunnerPosition(target, 1, false).z;
  assert.ok(next > 1.5 && next < target.z);
  assert.ok(m.cast(1, 0));
  m.step();
  assert.equal(target.z, 6.5);
  assert.equal(target.displacement.from, 1);
  assert.equal(raidVisualRunnerPosition(target, 0, false).z, next);
  let previous = next;
  for (let tick = 0; tick < RAID_IMPACT_FEEDBACK.displacementTicks; tick++) {
    const half = raidVisualRunnerPosition(target, 0.5, false).z;
    assert.ok(half > previous && half < target.z);
    m.step();
    previous = raidVisualRunnerPosition(target, 0, false).z;
    assert.ok(previous > half);
  }
  assert.equal(previous, target.z);
  assert.equal(target.displacement, undefined);
});

test('a blink goes directly to its target even during a push, and a lethal push carries the fallen body', () => {
  for (const lethal of [false, true]) {
    const m = prepare(),
      target = m.combatants[2];
    if (lethal) target.hp = 1;
    assert.ok(m.cast(0, 0));
    m.step();
    if (lethal) {
      assert.ok(target.respawn);
      assert.equal(raidCorpsePose(target).z, 1.5);
      assert.ok(raidCorpsePose(target, 0.5).z < target.z);
    } else {
      assert.ok(m.cast(target.slot, 1, 0));
      assert.equal(target.displacement, undefined);
      assert.equal(raidVisualRunnerPosition(target, 0, false).z, target.z);
    }
  }
});
