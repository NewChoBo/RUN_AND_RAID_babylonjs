import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { attackTiming } from '../../../src/content/combat/attack-timing.ts';
import { RAID_HZ } from '../../../src/game/raid/raid-rules.ts';
import { advanceTo } from '../../support/match.mjs';

test('Vallet begins a visible windup and launches, sounds and hits in order', () => {
  const match = new RaidMatch(['vallet', 'jade', 'flare', 'bastion']);
  const [caster, ally, target, other] = match.combatants;
  for (const runner of match.combatants) runner.basic = 300;
  Object.assign(caster, { x: 0, z: -15, rage: 100 });
  Object.assign(ally, { x: -6, z: -15 });
  Object.assign(target, { x: 0, z: -12 });
  Object.assign(other, { x: 6, z: -12 });
  assert.ok(match.cast(0, 3));
  assert.equal(match.actions[0].releaseTick, RAID_HZ);
  assert.deepEqual(match.actions[0].sound, { clip: 'shot', tick: RAID_HZ });
  advanceTo(match, RAID_HZ - 1);
  assert.equal(match.projectiles.length, 0);
  assert.equal(match.healthChanges.length, 0);
  assert.equal(caster.heroView.ultimateRecasts, 0);
  assert.equal(match.cast(0, 3), false);
  advanceTo(match, RAID_HZ);
  assert.equal(match.projectiles.length, 1);
  assert.equal(match.healthChanges.length, 0);
  assert.equal(caster.heroView.ultimateRecasts, 1);
  advanceTo(match, RAID_HZ + 6);
  assert.ok(match.healthChanges.some((hit) => hit.target === target.slot && hit.skill === 3));
});

test('Vallet windup can be interrupted', () => {
  const heroes = ['vallet', 'jade', 'flare', 'bastion'];
  const match = new RaidMatch(heroes);
  match.combatants[0].rage = 100;
  assert.ok(match.cast(0, 3));
  advanceTo(match, RAID_HZ - 1);
  match.combatants[0].stunned = 3;
  advanceTo(match, RAID_HZ);
  assert.equal(match.actions[0].cancelledAt, RAID_HZ);
  assert.equal(match.projectiles.length, 0);
  assert.equal(match.combatants[0].heroView.ultimateRecasts, 0);
});

test('Vallet fires a second charged shot up the road with no extra rage and cannot fire a third', () => {
  const match = new RaidMatch(['vallet', 'jade', 'flare', 'bastion']);
  const [caster] = match.combatants;
  for (const runner of match.combatants) runner.basic = 9999;
  caster.rage = 100;
  assert.ok(match.cast(0, 3));
  advanceTo(match, RAID_HZ);
  assert.equal(caster.rage, 0);
  // Snipe takes no aim: turned aside, Vallet still fires up the road.
  caster.yaw = Math.PI / 2;
  assert.ok(match.cast(0, 3, { dx: 1, dz: 0 }) === false);
  assert.ok(match.cast(0, 3));
  const second = match.actions.at(-1);
  assert.equal(second.releaseTick, 2 * RAID_HZ);
  assert.equal(caster.heroView.ultimateRecasts, 0);
  advanceTo(match, second.releaseTick);
  assert.ok(match.projectiles.some(({ skill, dx, dz }) => skill === 3 && dx === 0 && dz === 1));
  assert.equal(caster.heroView.ultimateRecasts, 0);
  assert.equal(match.cast(0, 3), false);
});

test('Vallet loses the unfired follow-up when its window expires or he is knocked out', () => {
  for (const knockedOut of [false, true]) {
    const match = new RaidMatch(['vallet', 'jade', 'flare', 'bastion']);
    const [caster] = match.combatants;
    for (const runner of match.combatants) runner.basic = 9999;
    caster.rage = 100;
    assert.ok(match.cast(0, 3));
    advanceTo(match, RAID_HZ);
    assert.equal(caster.heroView.ultimateRecasts, 1);
    if (knockedOut) {
      match.enqueueHit({ from: 2, target: 0, amount: 10000 });
      match.step();
      assert.ok(caster.respawn);
    } else advanceTo(match, 4 * RAID_HZ);
    assert.equal(caster.heroView.ultimateRecasts, 0);
    assert.equal(match.cast(0, 3), false);
  }
});

test('Vallet’s explosive round deals damage on arrival to the selected target only', () => {
  const heroes = ['vallet', 'jade', 'flare', 'bastion'];
  const setup = () => {
    const match = new RaidMatch(heroes);
    for (const runner of match.combatants) runner.basic = 300;
    Object.assign(match.combatants[0], { x: 0, z: -15 });
    Object.assign(match.combatants[2], { x: 0, z: -9 });
    Object.assign(match.combatants[3], { x: 1, z: -9 });
    return match;
  };
  const match = setup();
  assert.ok(match.cast(0, 0, 2));
  // 0.36 s of cast gauge, then the shot: the report and the round both wait for it.
  assert.equal(match.actions[0].releaseTick, 11);
  assert.equal(match.actions[0].sound.tick, 11);
  advanceTo(match, 10);
  assert.equal(match.homingShots.length, 0);
  advanceTo(match, 11);
  assert.equal(match.homingShots.length, 1);
  assert.equal(match.healthChanges.length, 0);
  advanceTo(match, 26);
  assert.deepEqual(
    match.healthChanges.map(({ target }) => target),
    [2],
  );
});

function lineup() {
  const match = new RaidMatch(['hammer', 'jade', 'rend', 'bastion']);
  for (const runner of match.combatants)
    Object.assign(runner, { basic: 300, brake: 0.4, appliedBrake: 0.4 });
  const [hammer, ally, target, splash] = match.combatants;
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
  assert.deepEqual(match.actions[0].sound, { clip: 'blade', tick: charge.throwRelease });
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
  splash.x = 3.5;
  advanceTo(match, charge.throwEnd - 1);
  assert.equal(target.stunned, 0);
  assert.deepEqual(match.healthChanges, []);
  for (let i = 0; i < 40 && shot.impactTick === null; i++) match.step();
  assert.equal(shot.impactTick, match.tick);
  assert.deepEqual(match.actions[0].motionImpact, {
    tick: match.tick,
    point: { x: shot.x, z: shot.z },
    height: shot.height,
  });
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

test('Hammer impact splashes within three metres at half the direct hit power', () => {
  for (const offset of [2.95, 3.05]) {
    const { match, hammer, target, splash } = lineup();
    assert.deepEqual(match.skillRange(hammer.slot, 3), { range: 10, radius: 3 });
    splash.x = offset;
    assert.ok(match.cast(hammer.slot, 3, target.slot));
    advanceTo(match, attackTiming.hammer.throwRelease + 15);
    const direct = match.healthChanges.find((hit) => hit.target === target.slot);
    const secondary = match.healthChanges.find((hit) => hit.target === splash.slot);
    assert.ok(direct);
    assert.equal(secondary?.beforeDefense, offset < 3 ? direct.beforeDefense / 2 : undefined);
  }
});

test('an interrupted throw never spawns a projectile', () => {
  const { match, hammer, target } = lineup();
  assert.ok(match.cast(hammer.slot, 3, target.slot));
  advanceTo(match, 5);
  hammer.stunned = 2;
  advanceTo(match, 35);
  assert.equal(match.actions[0].cancelledAt, 6);
  assert.deepEqual(match.homingShots, []);
  assert.deepEqual(match.healthChanges, []);
});

test('Hammer slam checks its circle at the downswing, and a basic misses a target that leaves reach', () => {
  const { match, hammer, target, splash } = lineup();
  target.z = hammer.z + 3.1;
  assert.ok(match.cast(0, 0));
  advanceTo(match, attackTiming.hammer.slamContact - 1);
  assert.deepEqual(match.healthChanges, []);
  splash.x = 0;
  splash.z = hammer.z + 2.9;
  match.step();
  assert.deepEqual(match.actions[0].impactOrigin, { x: hammer.x, z: hammer.z });
  assert.equal(match.actions[0].footprint.radius, 3);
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

function castQ(hero, metres) {
  const match = new RaidMatch([hero, 'jade', 'rend', 'bastion']);
  for (const runner of match.combatants)
    Object.assign(runner, { basic: 300, brake: 0.4, appliedBrake: 0.4, x: 0, z: -15 });
  const target = match.combatants[2];
  match.combatants[3].x = 8;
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

test('an unreleased Q is interrupted by stun', () => {
  for (const [hero, release] of qProjectiles) {
    const { match } = castQ(hero, 7);
    advanceTo(match, release - 1);
    match.combatants[0].stunned = 1;
    advanceTo(match, release + 12);
    assert.equal(match.actions[0].cancelledAt, release, hero);
    assert.equal(match.healthChanges.length, 0, hero);
  }
});
