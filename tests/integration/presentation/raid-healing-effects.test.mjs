import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { NullEngine, Scene } from '@babylonjs/core';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RAID_HZ, raidRecoveryFlightTicks } from '../../../src/game/raid/raid-rules.ts';
import { createHealingEffects } from '../../../src/platform/browser/babylon/effects/healing-effects.ts';

function setup(t, heroes = ['hammer', 'theresa', 'swift', 'freesia']) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createHealingEffects(scene, raidEffectSpace.groundPointAfter);
  const match = new RaidMatch(heroes);
  for (const r of match.combatants) r.basic = 999;
  const render = (reduced = false) => draw(match, match.combatants, 0, 0, () => 2, reduced);
  const enabled = (name) => scene.meshes.filter((mesh) => mesh.name === name && mesh.isEnabled());
  return { match, scene, render, enabled };
}

test('knockout light arcs from the fallen runner and gives way to a single pulse on the moving recipient', (t) => {
  const { match, scene, render, enabled } = setup(t);
  const [killer, , victim, other] = match.combatants;
  killer.hp -= 4;
  Object.assign(killer, { x: -2, z: 0 });
  Object.assign(victim, { x: 0.5, z: 0, hp: 1 });
  other.x = 6;
  assert.ok(match.cast(killer.slot, 0));
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
  render();
  const [flight] = match.healingFlights;
  const [mote] = enabled('healing energy mote');
  assert.deepEqual(mote.position.asArray(), [flight.x, flight.elevation + 1, flight.z]);
  assert.equal(enabled('healing pulse').length, 0);
  assert.equal(enabled('healing energy trail').length, 1);
  render(true);
  assert.equal(enabled('healing energy mote').length, 0);
  while (match.tick < flight.started + raidRecoveryFlightTicks(RAID_HZ) / 2) match.step();
  render();
  assert.ok(mote.position.y > 2);
  const mid = mote.position.clone();
  const meshCount = scene.meshes.length;
  render();
  assert.ok(mid.equals(mote.position), 're-rendering a paused tick does not advance the flight');
  assert.equal(scene.meshes.length, meshCount);
  killer.x = -5;
  while (match.tick < flight.arrives - 1) match.step();
  render();
  assert.ok(Math.abs(mote.position.x - killer.x) < 0.5);
  match.step();
  render();
  assert.equal(enabled('healing energy mote').length, 0);
  assert.equal(enabled('healing energy trail').length, 0);
  const [pulse] = enabled('healing pulse');
  assert.equal(pulse.position.x, killer.x);
  assert.equal(pulse.position.z, killer.z);
  assert.equal(enabled('healing arrival glow').length, 1);
  render(true);
  assert.ok(pulse.isEnabled());
  assert.equal(enabled('healing arrival glow').length, 0);
  for (let i = 0; i < 16; i++) match.step();
  render();
  assert.equal(enabled('healing pulse').length, 0);
});

test('Alice W casts an allied healing seal at full HP and keeps it on a moving recipient', (t) => {
  const { match, render, enabled } = setup(t, ['alice', 'jade', 'flare', 'swift']);
  const [caster, ally, enemy] = match.combatants;
  Object.assign(caster, { x: 0, z: -9 });
  Object.assign(ally, { x: 2, z: -8 });
  Object.assign(enemy, { x: 0, z: -5 });
  assert.ok(match.cast(caster.slot, 1, caster.slot));
  render();
  const [seal] = enabled('allied healing ring');
  const [star] = enabled('allied healing star');
  assert.ok(seal && star);
  assert.equal(match.healthChanges.length, 0);
  assert.equal(seal.position.x, caster.x);
  assert.equal(seal.material.emissiveColor.toHexString(), '#CBDFFF');
  const radius = seal.scaling.x;
  const starHeight = star.position.y;
  for (let i = 0; i < 10; i++) match.step(3);
  caster.x = -1;
  render();
  assert.equal(seal.position.x, -1);
  assert.ok(seal.scaling.x > radius && star.position.y > starHeight);
  render(true);
  assert.equal(enabled('allied healing star').length, 0);
  assert.ok(seal.isEnabled());

  while (match.tick < 27) match.step(3);
  render();
  assert.ok(!seal.isEnabled());
  caster.cooldowns[1] = 0;
  ally.hp -= 12;
  assert.ok(match.cast(caster.slot, 1, ally.slot));
  render();
  assert.equal(seal.position.x, ally.x);
  assert.equal(match.healthChanges.at(-1).skill, 1);
  assert.equal(match.healthChanges.at(-1).amount, 12);
  assert.equal(enabled('healing pulse').length, 0);

  while (match.tick < 54) match.step(3);
  caster.cooldowns[1] = 0;
  assert.ok(match.cast(caster.slot, 1, enemy.slot));
  match.step(3);
  render();
  assert.equal(enabled('allied healing ring').length, 0);
  assert.ok(match.healthChanges.some((hit) => hit.target === enemy.slot && hit.amount < 0));
  assert.ok(enemy.silenced > 0);
});

test('Theresa heals herself and her injured ally immediately, with no KO flight or effect for overheal', (t) => {
  for (const missing of [0, 6]) {
    const { match, render, enabled } = setup(t);
    const [ally, caster] = match.combatants;
    caster.x = ally.x;
    caster.z = ally.z;
    caster.hp -= missing;
    ally.hp -= missing;
    assert.ok(match.cast(caster.slot, 0));
    render();
    assert.equal(enabled('healing energy mote').length, 0);
    assert.equal(enabled('healing pulse').length, missing ? 2 : 0);
    caster.respawn = 50;
    render();
    assert.equal(enabled('healing pulse').length, missing ? 1 : 0);
  }
});
