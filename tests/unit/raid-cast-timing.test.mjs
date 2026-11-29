import assert from 'node:assert/strict';
import test from 'node:test';
import { attackTiming } from '../../src/content/raid/balance/attack-timing.ts';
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

const qProjectiles = [
  ['flare', attackTiming.flare.fireballRelease, [2, 9], [45, 0]],
  ['abyss', attackTiming.abyss.orbRelease, [2, 9], [0, 30]],
  ['froze', attackTiming.froze.lanceRelease, [3, 9], [30, 0]],
];

function castQ(hero, metres, version) {
  const match = new RaidMatch([hero, 'jade', 'rend', 'bastion'], undefined, [], version);
  for (const runner of match.runners)
    Object.assign(runner, { basic: 300, brake: 0.4, appliedBrake: 0.4, x: 0, z: -15 });
  const target = match.runners[2];
  match.runners[3].x = 8;
  target.x = 0.55;
  const dz = Math.sqrt(metres ** 2 - target.x ** 2);
  target.z += dz;
  assert.ok(match.cast(0, 0, hero === 'froze' ? target.slot : { dx: target.x, dz }));
  return { match, target };
}

test('fireball, dark orb and ice lance start at the release frame and deal damage and control on contact', () => {
  for (const [hero, release, flightTicks, control] of qProjectiles) {
    for (const [index, range] of [2, 7].entries()) {
      const { match, target } = castQ(hero, range);
      const { hp } = target;
      assert.equal(match.actions[0].releaseTick, release);
      advanceTo(match, release - 1);
      assert.equal(match.projectiles.length + match.homingShots.length, 0, hero);
      match.step();
      assert.equal(match.projectiles.length + match.homingShots.length, 1, hero);
      const impact = release + flightTicks[index];
      advanceTo(match, impact - 1);
      assert.equal(target.hp, hp, hero);
      assert.deepEqual([target.slowed, target.silenced], [0, 0], hero);
      match.step();
      assert.ok(target.hp < hp, hero);
      assert.equal(match.healthChanges[0].tick, impact, hero);
      assert.deepEqual([target.slowed, target.silenced], control, hero);
    }
  }
});

test('an unreleased Q is interrupted by stun and rule 45 replays still launch without a windup', () => {
  for (const [hero, release] of qProjectiles) {
    const { match } = castQ(hero, 7);
    advanceTo(match, release - 1);
    match.runners[0].stunned = 1;
    advanceTo(match, release + 12);
    assert.equal(match.actions[0].cancelledAt, release, hero);
    assert.equal(match.healthChanges.length, 0, hero);

    const legacy = castQ(hero, 7, 45).match;
    assert.equal(legacy.projectiles.length + legacy.homingShots.length, 1, hero);
    assert.equal(legacy.actions[0].releaseTick, undefined, hero);
  }
});
