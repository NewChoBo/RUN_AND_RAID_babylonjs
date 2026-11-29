import assert from 'node:assert/strict';
import test from 'node:test';
import { legacy, matchWithRules } from '../raid-rules-fixtures.mjs';
import { RaidFields } from '../../src/game/raid/combat/active-fields.ts';
import {
  raidRespawnTicks,
  RAID_RESPAWN_INVULNERABILITY_TICKS,
} from '../../src/game/raid/raid-rules.ts';
import {
  healthMeter,
  healthMeterPainter,
} from '../../src/features/raid/combat-feedback/raid-health-meter.ts';

function arena(heroes, version) {
  const match = matchWithRules(heroes, undefined, [], version);
  for (const r of match.runners)
    Object.assign(r, { x: -1.6, z: -6, brake: 0.4, appliedBrake: 0.4, basic: 10000 });
  return match;
}

test('a real knockout grants 45 ticks of invulnerability from revival, with movement and attacks enabled', () => {
  const match = arena(['froze', 'jade', 'drizz', 'flare']);
  const [runner, , attacker] = match.runners;
  const maxHp = runner.hp;
  assert.equal(healthMeter(runner, match.tick).invulnerable, false);
  runner.hp = 1;
  runner.shield = 60;
  assert.ok(match.cast(2, 1));
  match.step();
  assert.equal(runner.respawn, raidRespawnTicks(1));
  while (runner.respawn) match.step();
  const revived = match.tick;
  const expires = revived + RAID_RESPAWN_INVULNERABILITY_TICKS;
  assert.equal(expires - revived, 45);
  assert.equal(runner.hp, maxHp);
  assert.equal(runner.shield, 0);
  assert.equal(runner.respawnInvulnerableUntil, expires);
  assert.ok(healthMeter(runner, revived).invulnerable);

  attacker.x = runner.x;
  attacker.z = runner.z + 0.5;
  assert.ok(match.cast(0, 0, 2));
  assert.ok(match.move(0, 0.5, 0.4));
  const x = runner.x;
  const hp = attacker.hp;
  match.step();
  assert.ok(runner.x > x);
  match.move(0, 0, 0.4);
  while (match.tick < expires - 2) match.step();
  assert.ok(attacker.hp < hp);

  Object.assign(attacker, { x: runner.x, z: runner.z });
  runner.barrier = { amount: 8, capacity: 8, until: expires + 30 };
  const rage = runner.rage;
  function sweep() {
    attacker.cooldowns[2] = 0;
    assert.ok(match.jump(2));
    assert.ok(match.cast(2, 2));
    match.step();
  }
  sweep();
  assert.equal(match.tick, expires - 1);
  assert.equal(runner.hp, maxHp);
  assert.equal(runner.rage, rage);
  assert.equal(runner.barrier.amount, 8);
  assert.equal(runner.slowed, 0);
  assert.ok(healthMeter(runner, match.tick).invulnerable);
  sweep();
  assert.equal(match.tick, expires);
  assert.ok(runner.hp < maxHp);
  assert.ok(runner.rage > rage);
  assert.equal(runner.barrier, null);
  assert.ok(runner.slowed > 0);
  assert.equal(healthMeter(runner, match.tick).invulnerable, false);
});

test('a revived runner keeps Ice Shield against a spell, rejects Ignite and shield-piercing shots, and resumes taking hits after expiry', () => {
  const match = arena(['froze', 'jade', 'flare', 'longshot']);
  const [froze, , flare, archer] = match.runners;
  const hp = froze.hp;
  froze.respawn = 1;
  match.step();
  assert.ok(match.cast(0, 2));
  const guard = froze.heroView.guardUntil;
  assert.ok(match.cast(2, 1));
  assert.ok(match.cast(2, 2, 0));
  assert.equal(flare.heroView.burns.length, 0);
  assert.notEqual(flare.lastStrike, 0);
  archer.z = froze.z - 2;
  archer.rage = 100;
  assert.ok(match.cast(3, 3, { dx: 0, dz: 1 }));
  while (match.tick < froze.respawnInvulnerableUntil - 1) match.step();
  assert.equal(froze.hp, hp);
  assert.equal(froze.rage, 0);
  assert.equal(froze.heroView.guardUntil, guard);
  assert.equal(froze.heroView.iceBladesUntil, 0);
  assert.ok(!match.healthChanges.some((h) => h.target === 0));
  flare.cooldowns[1] = 0;
  assert.ok(match.cast(2, 1));
  match.step();
  assert.equal(froze.heroView.guardUntil, 0);
  assert.ok(froze.heroView.iceBladesUntil > match.tick);
  flare.cooldowns[2] = 0;
  assert.ok(match.cast(2, 2, 0));
  assert.equal(flare.heroView.burns[0].target, 0);
});

test('a poisoned basic on the revival tick cannot damage the runner or consume the poison', () => {
  const match = arena(['froze', 'jade', 'kali', 'flare']);
  const [runner, ally, kali] = match.runners;
  const hp = runner.hp;
  ally.x = 6;
  runner.respawn = 1;
  kali.z = -6.5;
  kali.basic = 0;
  assert.ok(match.cast(2, 1));
  match.step();
  assert.ok(kali.basic > 0);
  assert.ok(match.actions.some((cue) => cue.slot === 2 && cue.skill === 'basic'));
  assert.equal(runner.hp, hp);
  assert.equal(runner.rage, 0);
  assert.equal(kali.heroView.poisonArmed, true);
  while (match.tick < runner.respawnInvulnerableUntil - 1) match.step();
  kali.basic = 0;
  match.step();
  assert.ok(runner.hp < hp);
  assert.equal(kali.heroView.poisonArmed, false);
});

test('both damage and control-only field pulses respect the revival window', (t) => {
  // The shared field runner also supports pulses with no damage event to intercept.
  for (const [version, fields] of [
    [42, legacy.RaidFields],
    [undefined, RaidFields],
  ]) {
    const place = fields.prototype.place;
    for (const controlOnly of [false, true]) {
      if (controlOnly)
        t.mock.method(
          fields.prototype,
          'place',
          function (caster, skill, tick, point, radius, pulse) {
            return place.call(this, caster, skill, tick, point, radius, {
              ...pulse,
              effect: { kind: 'controlEnemies', control: pulse.effect.hit.control },
            });
          },
        );
      const match = arena(['froze', 'jade', 'abyss', 'flare'], version);
      const [runner] = match.runners;
      const hp = runner.hp;
      runner.respawn = 1;
      match.step();
      assert.ok(match.cast(2, 1, { x: runner.x, z: runner.z + 9 }));
      for (let i = 0; i < 30; i++) match.step();
      assert.equal(runner.slowed > 0, version < 43);
      assert.equal(runner.hp < hp, version < 43 && !controlOnly);
      assert.equal(Boolean(runner.displacement), version < 43 && !controlOnly);
    }
  }
});

test('old match rules still halve damage on revival and allow slows through', () => {
  for (const version of [39, 40, 41, 42, 43]) {
    const match = arena(['froze', 'jade', 'hammer', 'flare'], version);
    const [runner] = match.runners;
    const hp = runner.hp;
    runner.respawn = 1;
    match.step();
    assert.equal(runner.shield, version < 43 ? 45 : 0);
    assert.equal(healthMeter(runner, match.tick).invulnerable, version >= 43);
    assert.ok(match.cast(2, 0));
    match.step();
    assert.equal(hp - runner.hp, version < 43 ? 12 : 0);
    assert.equal(runner.slowed, version < 43 ? 30 : 0);
  }
});

test('shared HUD and overhead meter repaint on entry and expiry even at full health', () => {
  const match = arena(['kali', 'jade', 'hammer', 'flare']);
  const [runner] = match.runners;
  const rects = [];
  const ctx = {
    fillStyle: '',
    clearRect() {
      rects.length = 0;
    },
    fillRect() {
      rects.push(this.fillStyle);
    },
  };
  const paint = healthMeterPainter(ctx, 256, 32);
  assert.ok(paint(healthMeter(runner, 0), true));
  runner.respawn = 1;
  match.step();
  assert.ok(paint(healthMeter(runner, match.tick), true));
  assert.ok(rects.includes('#fff1b9'));
  assert.equal(paint(healthMeter(runner, runner.respawnInvulnerableUntil - 1), true), false);
  assert.ok(paint(healthMeter(runner, runner.respawnInvulnerableUntil), true));
  assert.ok(!rects.includes('#fff1b9'));
});
