import assert from 'node:assert/strict';
import { withoutRegeneration } from '../../support/regeneration.mjs';
import test from 'node:test';
import { hofTurretView } from '../../../src/game/heroes/hof/hof-turret-view.ts';
import { championDamage } from '../../../src/content/combat/hero-defenses.ts';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import {
  RaidMatch,
  RAID_HZ,
  RAID_LEAP_TICKS,
  raidRoadTravel,
} from '../../../src/game/raid/raid-match.ts';
import { RAID_FRONT_Z } from '../../../src/game/raid/movement/runner-motion.ts';
import { createRaidFeature } from '../../../src/game/raid/session/raid-feature.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';

test('four-player replay resolves drag-out from the same accepted inputs as the host', () => {
  const seats = ['kaiken', 'hof', 'alice', 'theresa'].map((hero, actor) => ({
    hero,
    actor: actor + 1,
  }));
  const host = new RaidRound(seats),
    peer = new RaidRound(seats);
  for (const [actor, payload] of [
    [1, { skill: 0, dx: -2, dz: 1 }],
    [2, { skill: 0, x: 2, z: 2 }],
    [3, { skill: 1, target: 0 }],
    [4, { skill: 0 }],
  ])
    assert.ok(host.enqueue(actor, { seq: 1, action: 'cast', payload }));
  assert.ok(peer.replay(host.advance(1)));
  for (const [actor, skill] of [
    [1, 1],
    [2, 1],
    [3, 2],
  ])
    assert.ok(host.enqueue(actor, { seq: 2, action: 'cast', payload: { skill, repeat: true } }));
  // A skill pressed during a cast time waits for its release (docs/architecture/COMBAT.md#스킬-입력).
  for (let i = 0; i < 2; i++) assert.ok(peer.replay(host.advance(6)));
  assert.ok(host.match.actions.some((cue) => cue.slot === 0 && cue.skill === 1));
  assert.equal(hofTurretView(host.match.combatants[2].heroView).turrets.length, 2);
  assert.ok(host.match.combatants[0].barrier);
  assert.deepEqual(peer.match.combatants, host.match.combatants);
  assert.deepEqual(peer.match.actions, host.match.actions);
});

function battle(hero) {
  const match = new RaidMatch([hero, 'jade', 'rime', 'hammer']);
  for (const r of match.combatants)
    Object.assign(r, { basic: 9999, brake: 0.4, appliedBrake: 0.4, x: 0, z: r.slot === 2 ? 3 : 0 });
  const cast = (payload) => createRaidFeature(match).commands.cast({ slot: 0 }, payload).ok;
  return { match, cast, r: match.combatants[0], enemy: match.combatants[2] };
}

test('directional quick cast keeps a successful bearing across misses, team pings and malformed commands', () => {
  const { match, cast, r } = battle('kaiken');
  assert.equal(cast({ skill: 1, repeat: true }), false);
  assert.ok(cast({ skill: 0, dx: -2, dz: 1 }));
  // A skill pressed during a cast time waits for its release (docs/architecture/COMBAT.md#스킬-입력).
  const halfMoon = match.actions.at(-1);
  while (halfMoon.releaseTick > match.tick) match.step();
  assert.ok(match.callTarget(0, 'wagon'));
  assert.equal(cast({ skill: 1, dx: 0, dz: 0 }), false);
  assert.equal(cast({ skill: 1, repeat: true, dx: 1 }), false);
  assert.equal(r.cooldowns[1], 0);
  assert.ok(cast({ skill: 1, repeat: true }));
  assert.equal(match.actions.at(-1).facing, Math.atan2(-2, 1));
  assert.equal(cast({ skill: 1, repeat: true }), false);
});

test('ground quick cast reuses relative distance and direction after the runner moves, including zero offset', () => {
  const { match, cast, r } = battle('hof');
  assert.ok(cast({ skill: 0, x: 2, z: 3 }));
  r.x = -1;
  r.z = 1;
  assert.equal(cast({ skill: 1, x: 20, z: 4 }), false);
  assert.ok(cast({ skill: 1, repeat: true }));
  const tower = hofTurretView(r.heroView).turrets[1];
  assert.ok(Math.abs(tower.x - 1) < 1e-8 && Math.abs(tower.z - 4) < 1e-8);
  assert.ok(cast({ skill: 2, x: r.x, z: r.z }));
  r.cooldowns[0] = 0;
  assert.deepEqual(match.previewRepeat(0, 0).point, { x: r.x, z: r.z });
});

test('Hammer quick cast remembers the selected ground offset when his body stops at the wagon', () => {
  const { match, cast, r } = battle('hammer');
  Object.assign(r, { x: 0, z: 7 });
  assert.ok(cast({ skill: 1, x: 6, z: 15 }));
  for (let tick = 0; tick < RAID_LEAP_TICKS; tick++) match.step();
  assert.equal(r.z, RAID_FRONT_Z);
  Object.assign(r, { x: -4, z: 0 });
  r.cooldowns[1] = 0;
  assert.equal(cast({ skill: 1, x: -4, z: 14 }), false);
  const preview = match.previewRepeat(0, 1);
  assert.equal(preview.status, 'ready');
  assert.deepEqual(preview.point, { x: 2, z: 8 });
  assert.ok(cast({ skill: 1, repeat: true }));
  for (let tick = 0; tick < RAID_LEAP_TICKS; tick++) match.step();
  const landing = match.actions.findLast((cue) => cue.slot === 0 && cue.skill === 1);
  assert.deepEqual(landing.to, { x: 2, z: 8 - raidRoadTravel(RAID_LEAP_TICKS) });
});

test('target quick cast remembers the selected unit before impact and validates current life, team and range', () => {
  const { match, cast, r, enemy } = battle('alice');
  assert.ok(cast({ skill: 1, target: 1 }));
  assert.ok(cast({ skill: 2, repeat: true }));
  assert.ok(match.combatants[1].barrier);
  r.cooldowns[1] = r.cooldowns[2] = 0;
  assert.ok(cast({ skill: 1, target: enemy.slot }));
  enemy.z = 40;
  assert.equal(cast({ skill: 2, repeat: true }), false);
  assert.equal(r.cooldowns[2], 0);
  enemy.z = 3;
  enemy.hp = 1;
  match.step();
  assert.ok(enemy.respawn);
  enemy.respawn = 1;
  match.step();
  assert.equal(cast({ skill: 2, repeat: true }), false);
});

test('Vallet R takes no aim and fires up the road after its windup, wherever the last target is', () => {
  const { match, cast, r, enemy } = battle('vallet');
  assert.ok(cast({ skill: 0, target: enemy.slot }));
  // A skill pressed during a cast time waits for its release (docs/architecture/COMBAT.md#스킬-입력).
  const round = match.actions.at(-1);
  while (round.releaseTick > match.tick) match.step();
  enemy.x = 4;
  r.rage = 100;
  r.yaw = -Math.PI / 2;
  assert.equal(cast({ skill: 3, dx: 1, dz: 0 }), false);
  assert.equal(cast({ skill: 3, repeat: true }), false);
  assert.ok(cast({ skill: 3 }));
  assert.equal(match.projectiles.length, 0);
  for (let i = 0; i < RAID_HZ; i++) match.step();
  assert.deepEqual([match.projectiles[0].dx, match.projectiles[0].dz], [0, 1]);
});

test('Theresa taps both heals at her feet and the ultimate samples moving allies once per second', () => {
  const { match, r, cast } = battle('theresa');
  withoutRegeneration(match);
  const ally = match.combatants[1];
  r.hp = ally.hp = 20;
  r.rage = 100;
  assert.equal(cast({ skill: 0, ally: 1 }), false);
  assert.ok(cast({ skill: 0 }));
  // Theresa restores 125 to herself and half of it, rounded, to her ally (guide 5747).
  assert.deepEqual([r.hp, ally.hp], [145, 83]);
  assert.ok(cast({ skill: 3 }));
  ally.x = 8;
  for (let i = 0; i < RAID_HZ; i++) match.step();
  assert.deepEqual([r.hp, ally.hp], [145, 83]);
  ally.x = 1;
  for (let i = 0; i < RAID_HZ; i++) match.step();
  assert.deepEqual([r.hp, ally.hp], [145, 158]);
});

test('Emergency Escape lands on a second tap or after two seconds with a single impact and cooldown', () => {
  for (const recast of [true, false]) {
    const { match, r, cast, enemy } = battle('vallet');
    assert.ok(cast({ skill: 2 }));
    const hp = enemy.hp;
    for (let i = 0; i < 30; i++) match.step();
    assert.ok(combatantHeight(r) > 3);
    assert.equal(enemy.hp, hp);
    // The landing reaches 2 m, so the rival stays beside the spot Vallet comes down on.
    const beside = () => Object.assign(enemy, { x: r.x, z: r.z + 1.5 });
    beside();
    if (recast) {
      assert.ok(cast({ skill: 2 }));
      // About 0.15 s of slam follows the second tap.
      for (let i = 0; i < 0.15 * RAID_HZ; i++) {
        assert.equal(enemy.hp, hp);
        beside();
        match.step();
      }
    } else
      for (let i = 0; i < 30; i++) {
        beside();
        match.step();
      }
    assert.equal(combatantHeight(r), 0);
    assert.equal(enemy.hp, hp - championDamage(enemy.hero, 'magic', 140));
    assert.equal(r.cooldownDurations[2], 21 * RAID_HZ);
    assert.equal(cast({ skill: 2 }), false);
  }
});

test('Freesia can shield an ally or blind an enemy, conceal herself, and plant a trap on empty ground', () => {
  const { match, r, cast, enemy } = battle('freesia');
  assert.ok(cast({ skill: 1, target: 1 }));
  assert.ok(match.combatants[1].controlGuardUntil);
  r.cooldowns[1] = 0;
  assert.ok(cast({ skill: 1, target: 2 }));
  match.step();
  assert.ok(enemy.blindUntil);
  assert.ok(cast({ skill: 2 }));
  assert.equal(match.canTarget(2, 0), false);
  r.rage = 100;
  const hp = enemy.hp;
  assert.ok(cast({ skill: 3, x: -6, z: 3 }));
  match.step();
  assert.equal(enemy.hp, hp);
  enemy.x = -6;
  match.step();
  assert.equal(enemy.hp, hp - championDamage(enemy.hero, 'magic', 225));
  assert.equal(enemy.slowed, 90);
});

test('a missed Fist of Ruin never moves Drizz or damages a nearby enemy', () => {
  const { match, r, cast, enemy } = battle('drizz');
  r.rage = 100;
  const hp = enemy.hp;
  assert.ok(cast({ skill: 3, dx: -1, dz: 0 }));
  for (let i = 0; i < 30; i++) match.step();
  assert.equal(r.x, 0);
  assert.equal(r.dash, null);
  assert.equal(enemy.hp, hp);
});
