import assert from 'node:assert/strict';
import test from 'node:test';
import { activeCombatAction, combatAimFacing } from '../../../src/game/combat/combat-facing.ts';
import { raidFacing } from '../../../src/game/raid/movement/raid-facing.ts';
import { movementInput } from '../../../src/game/combat/movement/movement-input.ts';
import { RaidMatch, raidRoadTravel } from '../../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { RAID_HZ, RAID_LOCOMOTION, RAID_RUN_LIMIT_X } from '../../../src/game/raid/raid-rules.ts';

function arena(hero) {
  const match = new RaidMatch([hero, 'alice', 'hammer', 'longshot']);
  for (const r of match.combatants)
    Object.assign(r, { x: 0, z: 0, brake: 0.4, appliedBrake: 0.4, basic: 1000 });
  return match;
}

test('Kaiken faces along each sword wave through the last tick of its swing', () => {
  for (const [skill, duration] of [
    [0, 30],
    [1, 38],
  ]) {
    const match = arena('kaiken');
    assert.ok(match.cast(0, skill, { dx: 1, dz: 0 }));
    const cue = match.actions[0];
    assert.equal(activeCombatAction(match.actions, 0, cue.tick + duration - 1), cue);
    assert.equal(activeCombatAction(match.actions, 0, cue.tick + duration), undefined);
  }
});

test('directional preview and release agree in all four directions, independently of steering', () => {
  for (const [dx, dz] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ]) {
    const m = arena('kaiken'),
      r = m.combatants[0];
    r.side = -0.5;
    const expected = Math.atan2(dx, dz);
    const preview = m.previewSkill(0, 0, { x: dx, z: dz });
    assert.equal(combatAimFacing(preview), expected);
    assert.ok(m.cast(0, 0, { dx, dz }));
    assert.equal(m.actions[0].facing, expected);
    r.x += 4;
    assert.equal(raidFacing(r, m.actions[0]), expected);
    assert.equal(raidFacing(r), -0.125);
  }
});

test('targeted casts face the selected body and Hammer keeps his takeoff heading at touchdown', () => {
  const m = arena('hammer'),
    [r, , enemy] = m.combatants;
  enemy.z = -1;
  r.rage = 100;
  assert.equal(combatAimFacing(m.previewSkill(0, 3, { x: 0, z: -1 })), undefined);
  assert.equal(combatAimFacing(m.previewSkill(0, 3, null, enemy.slot)), Math.PI);
  assert.ok(m.cast(0, 3, enemy.slot));
  enemy.x = 3;
  assert.equal(m.actions.at(-1).facing, Math.PI);
  assert.equal(combatAimFacing(m.previewSkill(0, 0, null)), undefined);
  assert.ok(m.cast(0, 1, { x: -2, z: 0 }));
  assert.equal(raidFacing(r), -Math.PI / 2);
  while (r.leap) m.step();
  assert.equal(m.actions.findLast((a) => a.slot === 0 && a.skill === 1).facing, -Math.PI / 2);
});

test('Vallet faces his shotgun, and a Longshot dash at the lane edge faces his steering input', () => {
  const m = arena('vallet'),
    r = m.combatants[0];
  assert.ok(m.cast(0, 1, { dx: -1, dz: 0 }));
  assert.ok(r.dash.to.x > r.x);
  const shots = m.actions.filter((c) => c.slot === r.slot && c.skill === 1);
  assert.equal(shots.length, 2);
  assert.ok(shots.every((c) => c.facing === -Math.PI / 2));
  assert.equal(raidFacing(r, shots[0]), -Math.PI / 2);
  const dash = arena('longshot'),
    archer = dash.combatants[0];
  archer.x = RAID_RUN_LIMIT_X;
  assert.ok(dash.move(0, 1, 1, true));
  assert.ok(dash.cast(0, 2));
  assert.equal(archer.dash.from.x, archer.dash.to.x);
  assert.equal(raidFacing(archer), Math.atan2(1, -1));
});

test('WALK keeps the forward heading and points steering-driven dashes backward', () => {
  for (const [hero, skill] of [
    ['rildin', 2],
    ['kaiken', 2],
    ['longshot', 2],
    ['magnus', 0],
  ]) {
    const match = arena(hero);
    const runner = match.combatants[0];
    if (hero === 'magnus') {
      runner.rage = 100;
      assert.ok(match.cast(0, 3));
    }
    assert.ok(match.move(0, 0, 1, true));
    for (let i = 0; i < 10; i++) match.step();
    const start = runner.z;
    assert.equal(raidFacing(runner), 0);
    for (let i = 0; i < RAID_HZ; i++) match.step();
    const groundTravel = runner.z - start + raidRoadTravel(RAID_HZ);
    assert.ok(
      Math.abs(
        groundTravel - (RAID_LOCOMOTION.roadMetresPerSecond + RAID_LOCOMOTION.walkMetresPerSecond),
      ) < 1e-8,
    );
    assert.ok(match.move(0, -1, 1, true));
    const diagonal = Math.atan2(-1, -1);
    assert.equal(raidFacing(runner), -0.25);
    assert.equal(match.previewSkill(0, skill, null).kind, 'pulse');
    assert.ok(match.cast(0, skill));
    assert.ok(runner.dash.to.x < runner.x && runner.dash.to.z < runner.z);
    assert.ok(Math.abs(raidFacing(runner) - diagonal) < 1e-8);
    const takeoff = { x: runner.x, z: runner.z };
    const tick = match.tick;
    const destination = runner.dash.to;
    // Longshot's leap and Magnus's shield charge follow the steering; the rest keep their way.
    const steered = hero === 'longshot' || hero === 'magnus';
    assert.ok(match.move(0, 1, 0));
    if (hero === 'magnus') assert.notDeepEqual(runner.dash.to, destination);
    else assert.equal(runner.dash.to, destination);
    const inFlight = steered ? Math.PI / 2 : diagonal;
    assert.ok(Math.abs(raidFacing(runner) - inFlight) < 1e-8);
    while (runner.dash) match.step();
    if (steered) assert.ok(runner.x > takeoff.x);
    if (hero === 'longshot') assert.ok(Math.abs(runner.z - takeoff.z) < 1e-8);
    else if (!steered) assert.ok(runner.z + raidRoadTravel(match.tick - tick) < takeoff.z);
  }
});

test('WALK and ordinary pacing can share a speed without sharing a cast direction', () => {
  const walk = movementInput(0, 0.5, true);
  const pace = movementInput(0, 0.5, false);
  assert.equal(walk.brake, pace.brake);
  assert.equal(walk.yaw, Math.PI);
  assert.equal(pace.yaw, 0);
  assert.equal(movementInput(0.02, 0.02, true).yaw, 0);
});

test('steering-driven dashes keep each forward angle from ten to two o’clock', () => {
  for (const [hero, skill] of [
    ['rildin', 2],
    ['kaiken', 2],
    ['longshot', 2],
    ['magnus', 0],
  ]) {
    for (const hour of [-2, -1, 0, 1, 2]) {
      const match = arena(hero);
      const runner = match.combatants[0];
      if (hero === 'magnus') {
        runner.rage = 100;
        assert.ok(match.cast(0, 3));
      }
      const angle = (hour * Math.PI) / 6;
      assert.ok(match.move(0, 0, 0.4, angle));
      assert.ok(match.cast(0, skill), hero);
      assert.ok(runner.dash, hero);
      assert.ok(Math.abs(raidFacing(runner) - angle) < 1e-8, hero);
      const { x, z } = runner;
      const tick = match.tick;
      while (runner.dash) match.step();
      const roadRelativeZ = runner.z + (hero === 'magnus' ? raidRoadTravel(match.tick - tick) : 0);
      assert.ok(roadRelativeZ > z, hero);
      assert.equal(Math.sign(runner.x - x), Math.sign(hour), hero);
    }
  }
});

test('Magnus shield Q runs for two seconds at 125 percent of open ground speed', () => {
  const match = arena('magnus');
  const runner = match.combatants[0];
  runner.z = -25;
  assert.ok(match.cast(0, 3));
  assert.ok(match.cast(0, 0));
  const start = runner.z;
  while (runner.dash) match.step();
  assert.equal(match.tick, 2 * RAID_HZ);
  const travel = runner.z - start + raidRoadTravel(match.tick);
  const freeRun = RAID_LOCOMOTION.roadMetresPerSecond + RAID_LOCOMOTION.runMetresPerSecond;
  assert.ok(Math.abs(travel - 2 * freeRun * 1.25) < 1e-8);
});

test('the automatic basic attack still picks the target ahead while WALK is held', () => {
  const match = arena('hammer');
  const [runner, , ahead, behind] = match.combatants;
  ahead.z = 1.7;
  behind.z = -1.4;
  runner.basic = 0;
  assert.ok(match.move(0, 0, 1, true));
  match.step();
  const attack = match.actions.find((cue) => cue.slot === 0 && cue.skill === 'basic');
  assert.ok(attack && attack.to.z > attack.from.z);
});

test('a host and peer follow held steering for E after a W in the opposite direction', () => {
  const seats = ['kaiken', 'alice', 'hammer', 'longshot'].map((hero, i) => ({
    hero,
    actor: i + 1,
  }));
  const host = new RaidRound(seats),
    peer = new RaidRound(seats);
  const slot = host.slot(1);
  for (const { match } of [host, peer]) {
    for (const r of match.combatants)
      Object.assign(r, { x: 0, z: 0, brake: 0.4, appliedBrake: 0.4, basic: 1000 });
    match.combatants[slot].basic = 4;
    match.combatants[2].z = 1;
  }
  assert.ok(host.enqueue(1, { seq: 1, action: 'cast', payload: { skill: 1, dx: -1, dz: 0 } }));
  for (let i = 0; i < 4; i++) assert.ok(peer.replay(host.advance(6)));
  assert.ok(host.match.projectiles.some((shot) => shot.caster === slot && shot.skill === 1));
  assert.ok(!host.match.actions.some((c) => c.skill === 'basic' && c.slot === slot));
  assert.ok(
    host.enqueue(1, { seq: 2, action: 'move', payload: { side: 1, brake: 0, yaw: Math.PI / 3 } }),
  );
  assert.ok(host.enqueue(1, { seq: 3, action: 'cast', payload: { skill: 2 } }));
  assert.ok(peer.replay(host.advance(1)));
  const runner = host.match.combatants[slot];
  assert.equal(runner.yaw, Math.PI / 3);
  assert.ok(Math.abs(runner.dash.facing - runner.yaw) < 1e-8);
  assert.deepEqual(peer.match.combatants[slot].dash, host.match.combatants[slot].dash);
  assert.deepEqual(peer.match.actions, host.match.actions);
});
