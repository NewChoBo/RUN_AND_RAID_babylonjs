import assert from 'node:assert/strict';
import test from 'node:test';
import {
  raidActiveAction,
  raidAimFacing,
  raidFacing,
} from '../../src/game/raid/movement/raid-facing.ts';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../src/game/raid/session/raid-round.ts';
import { RAID_RUN_LIMIT_X } from '../../src/game/raid/raid-rules.ts';

function arena(hero) {
  const match = new RaidMatch([hero, 'alice', 'hammer', 'longshot']);
  for (const r of match.runners)
    Object.assign(r, { x: 0, z: 0, brake: 0.4, appliedBrake: 0.4, basic: 1000 });
  return match;
}

test('directional preview and release agree in all four directions, independently of steering', () => {
  for (const [dx, dz] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ]) {
    const m = arena('kaiken'),
      r = m.runners[0];
    r.side = -0.5;
    const expected = Math.atan2(dx, dz);
    const preview = m.previewSkill(0, 0, { x: dx, z: dz });
    assert.equal(raidAimFacing(preview), expected);
    assert.ok(m.cast(0, 0, { dx, dz }));
    assert.equal(m.actions[0].facing, expected);
    r.x += 4;
    assert.equal(raidFacing(r, m.actions[0]), expected);
    assert.equal(raidFacing(r), -0.125);
  }
});

test('targeted casts face the selected body and Hammer keeps his takeoff heading at touchdown', () => {
  const m = arena('hammer'),
    [r, , enemy] = m.runners;
  enemy.z = -1;
  r.rage = 100;
  assert.equal(raidAimFacing(m.previewSkill(0, 3, { x: 0, z: -1 })), undefined);
  assert.equal(raidAimFacing(m.previewSkill(0, 3, null, enemy.slot)), Math.PI);
  assert.ok(m.cast(0, 3, enemy.slot));
  enemy.x = 3;
  assert.equal(m.actions.at(-1).facing, Math.PI);
  assert.equal(raidAimFacing(m.previewSkill(0, 0, null)), undefined);
  assert.ok(m.cast(0, 1, { x: -2, z: 0 }));
  assert.equal(raidFacing(r), -Math.PI / 2);
  while (r.leap) m.step();
  assert.equal(m.actions.findLast((a) => a.slot === 0 && a.skill === 1).facing, -Math.PI / 2);
});

test('Vallet faces his shotgun, and a Longshot dash at the lane edge faces its original aim', () => {
  const m = arena('vallet'),
    r = m.runners[0];
  assert.ok(m.cast(0, 1, { dx: -1, dz: 0 }));
  assert.ok(r.dash.to.x > r.x);
  const shots = m.actions.filter((c) => c.slot === r.slot && c.skill === 1);
  assert.equal(shots.length, 2);
  assert.ok(shots.every((c) => c.facing === -Math.PI / 2));
  assert.equal(raidFacing(r, shots[0]), -Math.PI / 2);
  const dash = arena('longshot'),
    archer = dash.runners[0];
  archer.x = RAID_RUN_LIMIT_X;
  assert.ok(dash.cast(0, 2, { dx: 1, dz: -1 }));
  assert.equal(archer.dash.from.x, archer.dash.to.x);
  assert.equal(raidFacing(archer), Math.atan2(1, -1));
});

test('Full Moon follows a backward Q or W through its final pose, then defaults to road forward', () => {
  for (const [skill, duration] of [
    [0, 30],
    [1, 38],
  ]) {
    for (const ticks of [17, duration - 1, duration]) {
      const m = arena('kaiken'),
        r = m.runners[0];
      assert.ok(m.cast(0, skill, { dx: 0, dz: -1 }));
      for (let i = 0; i < ticks; i++) m.step();
      const expected = ticks < duration ? Math.PI : 0;
      assert.equal(raidFacing(r, raidActiveAction(m.actions, r.slot, m.tick)), expected);
      assert.ok(m.cast(0, 2));
      assert.equal(raidFacing(r), expected);
      while (r.dash) m.step();
      assert.equal(m.actions.findLast((a) => a.slot === 0 && a.phase === 'spin').facing, expected);
    }
  }
});

test('a host and peer keep a sideways W until the following E without an unseen basic', () => {
  const seats = ['kaiken', 'alice', 'hammer', 'longshot'].map((hero, i) => ({
    hero,
    actor: i + 1,
  }));
  const host = new RaidRound(seats),
    peer = new RaidRound(seats);
  const slot = host.slot(1);
  for (const { match } of [host, peer]) {
    for (const r of match.runners)
      Object.assign(r, { x: 0, z: 0, brake: 0.4, appliedBrake: 0.4, basic: 1000 });
    match.runners[slot].basic = 4;
    match.runners[2].z = 1;
  }
  assert.ok(host.enqueue(1, { seq: 1, action: 'cast', payload: { skill: 1, dx: -1, dz: 0 } }));
  for (let i = 0; i < 4; i++) assert.ok(peer.replay(host.advance(6)));
  assert.ok(host.match.projectiles.some((shot) => shot.caster === slot && shot.skill === 1));
  assert.ok(!host.match.actions.some((c) => c.skill === 'basic' && c.slot === slot));
  assert.ok(host.enqueue(1, { seq: 2, action: 'cast', payload: { skill: 2 } }));
  assert.ok(peer.replay(host.advance(1)));
  assert.equal(host.match.runners[slot].dash.facing, -Math.PI / 2);
  assert.deepEqual(peer.match.runners[slot].dash, host.match.runners[slot].dash);
  assert.deepEqual(peer.match.actions, host.match.actions);
});
