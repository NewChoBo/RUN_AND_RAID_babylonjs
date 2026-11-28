import assert from 'node:assert/strict';
import test from 'node:test';
import { attackTiming } from '../../src/content/raid/attack-timing.ts';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';

function advanceTo(match, tick) {
  while (match.tick < tick) match.step();
}

function lineup(version) {
  const match = new RaidMatch(['hammer', 'jade', 'rend', 'bastion'], undefined, [], version);
  for (const runner of match.runners)
    Object.assign(runner, { basic: 300, brake: 0.4, appliedBrake: 0.4 });
  const [hammer, ally, target, splash] = match.runners;
  Object.assign(hammer, { x: 0, z: -15, rage: 100 });
  Object.assign(ally, { x: -8, z: -22 });
  Object.assign(target, { x: 0, z: -9 });
  Object.assign(splash, { x: 8, z: -9 });
  return { match, hammer, target, splash };
}

test('Hammer throws after the windup and his projectile stuns only on reaching its moving target', () => {
  const { match, hammer, target, splash } = lineup();
  const charge = attackTiming.hammer;
  assert.ok(match.cast(hammer.slot, 3, target.slot));
  assert.equal(match.actions[0].releaseTick, charge.throwRelease);
  assert.equal(hammer.rage, 0);
  advanceTo(match, charge.throwRelease - 1);
  assert.deepEqual(match.homingShots, []);
  assert.deepEqual(match.healthChanges, []);
  match.step();
  const [shot] = match.homingShots;
  assert.equal(shot.launchTick, match.tick);
  assert.equal(shot.impactTick, null);
  assert.equal(shot.z, hammer.z);
  match.step();
  assert.ok(Math.abs(shot.z - hammer.z - charge.throwSpeed / 30) < 1e-6);
  target.x = 1;
  splash.x = 5;
  advanceTo(match, charge.throwEnd - 1);
  assert.equal(target.stunned, 0);
  assert.deepEqual(match.healthChanges, []);
  for (let i = 0; i < 40 && shot.impactTick === null; i++) match.step();
  assert.equal(shot.impactTick, match.tick);
  assert.deepEqual([shot.x, shot.z], [target.x, target.z]);
  assert.equal(target.stunned, 45);
  assert.equal(splash.stunned, 0);
  assert.deepEqual(
    match.healthChanges.map((hit) => hit.target),
    [target.slot, splash.slot],
  );
});

test('an adjacent target can be hit during follow-through, once the released hammer reaches it', () => {
  const { match, hammer, target } = lineup();
  target.z = hammer.z + 1;
  assert.ok(match.cast(hammer.slot, 3, target.slot));
  advanceTo(match, attackTiming.hammer.throwRelease + 1);
  assert.equal(target.stunned, 0);
  assert.equal(match.homingShots[0].impactTick, null);
  match.step();
  assert.equal(target.stunned, 45);
  assert.ok(match.tick < attackTiming.hammer.throwEnd);
});

test('an interrupted throw never spawns a projectile and v44 replays keep their cast-time hit', () => {
  const { match, hammer, target } = lineup();
  assert.ok(match.cast(hammer.slot, 3, target.slot));
  advanceTo(match, 5);
  hammer.stunned = 2;
  advanceTo(match, 35);
  assert.equal(match.actions[0].cancelledAt, 6);
  assert.deepEqual(match.homingShots, []);
  assert.deepEqual(match.healthChanges, []);

  const old = lineup(44);
  assert.ok(old.match.cast(0, 3, old.target.slot));
  old.match.step();
  assert.equal(old.target.stunned, 45);
  assert.deepEqual(old.match.homingShots, []);
});

test('Hammer slam checks its circle at the downswing, and a basic misses a target that leaves reach', () => {
  const { match, hammer, target, splash } = lineup();
  target.z = hammer.z + 4;
  assert.ok(match.cast(0, 0));
  advanceTo(match, attackTiming.hammer.slamContact - 1);
  assert.deepEqual(match.healthChanges, []);
  target.x = 8;
  splash.x = 0;
  splash.z = hammer.z + 2;
  match.step();
  assert.deepEqual(match.actions[0].impactOrigin, { x: hammer.x, z: hammer.z });
  assert.deepEqual(
    match.healthChanges.map((hit) => hit.target),
    [splash.slot],
  );

  hammer.basic = 0;
  splash.z = hammer.z + 1;
  match.step();
  const basic = match.actions.at(-1);
  assert.equal(basic.skill, 'basic');
  splash.x = 8;
  advanceTo(match, basic.releaseTick);
  assert.equal(match.healthChanges.length, 1);
});
