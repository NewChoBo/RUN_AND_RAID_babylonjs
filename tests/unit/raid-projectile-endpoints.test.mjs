import assert from 'node:assert/strict';
import test from 'node:test';
import { raidChampionDamage } from '../../src/content/raid/balance/defenses.ts';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';
import { RaidProjectiles } from '../../src/game/raid/combat/projectiles/raid-projectiles.ts';
import { raidProjectileTargets } from '../../src/game/raid/combat/projectiles/raid-projectile-targets.ts';
import { RaidDeployables } from '../../src/game/raid/combat/raid-deployables.ts';

test('deployment target IDs distinguish owners and replacements in the same tick', () => {
  const first = new RaidDeployables();
  const second = new RaidDeployables();
  const point = { x: 0, z: 0 };
  const spec = { maxHp: 1, lifetimeTicks: 10, contactRadius: 1 };
  first.place(point, 3, { slot: 0, team: 0 }, spec, {});
  second.place(point, 3, { slot: 1, team: 0 }, spec, {});
  const [previous] = first.items;
  first.remove(previous);
  first.place(point, 3, { slot: 0, team: 0 }, spec, {});
  const ids = [previous, first.items[0], second.items[0]].map((item) => item.targetId);
  assert.equal(new Set(ids).size, 3);
});

test('equal-time sweeps prefer the objective while splash keeps slots and deployables first', () => {
  const match = new RaidMatch(['flare', 'hammer', 'hammer', 'hammer']);
  const [caster, , rival, extra] = match.runners;
  Object.assign(rival, { x: caster.x, z: caster.z });
  extra.respawn = 1;
  const targetId = 'deployment:2:0:1';
  const deployment = {
    x: caster.x,
    z: caster.z,
    targetId,
    vitals: { contactRadius: 0.5, team: 1 },
  };
  const previous = match.runners.map(({ x, z }) => ({ x, z, height: 0 }));
  const attack = {
    kind: 'projectile',
    flight: {
      reach: 1,
      speed: 30,
      angles: [0],
      pierces: false,
      contact: { halfWidth: 0.5, halfDepth: 0.5 },
    },
    hit: { powerScale: 1 },
    splashRadius: 3,
  };
  for (const [fraction, expected] of [
    [0, ['wagon', rival.slot, targetId]],
    [1, [rival.slot, targetId, 'wagon']],
  ]) {
    const objective = {
      id: 'wagon',
      projectileContact: () => fraction,
      splashPoint: () => caster,
    };
    const projectiles = new RaidProjectiles();
    projectiles.launch(caster, 0, { dx: 0, dz: 1 }, attack, 30);
    const order = [];
    const targets = raidProjectileTargets(
      match.runners,
      previous,
      () => 0,
      [deployment],
      objective,
    );
    projectiles.step(
      (slot) => match.runners[slot].team,
      1,
      (_caster, target) => order.push(target),
      targets,
    );
    assert.deepEqual(order, expected);
  }
});

test('a fireball ending in its first tick leaves its own shape at the contact for that tick', () => {
  const match = new RaidMatch(['hammer', 'hammer', 'flare', 'hammer']);
  const [target, , caster] = match.runners;
  for (const runner of match.runners)
    Object.assign(runner, { basic: 999, brake: 0.4, appliedBrake: 0.4 });
  target.x = caster.x - 1.12;
  target.z = caster.z;
  target.stunned = 2;
  const hp = target.hp;
  assert.ok(match.cast(caster.slot, 0, { dx: -1, dz: 0 }));
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  target.stunned = 2;
  const [shot] = match.projectiles;
  const contactX = target.x + shot.attack.flight.contact.halfDepth;

  match.step();
  assert.equal(match.projectiles.length, 0);
  assert.deepEqual(match.endedProjectiles, [shot]);
  assert.ok(Math.abs(shot.x - contactX) < 1e-9);
  assert.ok(Math.abs(shot.z - target.z) < 1e-9);
  assert.equal(shot.remaining, 0);
  assert.equal(target.hp, hp - raidChampionDamage(target.hero, 'magic', 30));
  match.step();
  assert.equal(match.endedProjectiles.length, 0);
  assert.equal(target.hp, hp - raidChampionDamage(target.hero, 'magic', 30));
});

test('a missed shot ends at its range and clears on the next tick and in a fresh match', () => {
  const match = new RaidMatch('flare');
  assert.ok(match.cast(0, 0, { dx: -1, dz: 0 }));
  const release = match.actions.at(-1).releaseTick;
  assert.equal(match.projectiles.length, 0);
  while (match.tick < release) match.step();
  const [shot] = match.projectiles;
  const endX = shot.x - shot.attack.flight.reach;
  while (match.projectiles.length && match.tick < 40) match.step();
  assert.deepEqual(match.endedProjectiles, [shot]);
  assert.ok(Math.abs(shot.x - endX) < 1e-9);
  assert.equal(shot.remaining, 0);
  assert.equal(new RaidMatch('flare').endedProjectiles.length, 0);
  match.step();
  assert.equal(match.endedProjectiles.length, 0);
});
