import assert from 'node:assert/strict';
import test from 'node:test';
import { HEROES } from '../../../src/game/heroes/hero-catalog.ts';
import { RAID_HZ, RaidMatch } from '../../../src/game/raid/raid-match.ts';

function practice() {
  const match = new RaidMatch(['vallet', 'hammer', 'alice', 'longshot']);
  for (const r of match.combatants)
    Object.assign(r, { basic: 1000, brake: 0.4, appliedBrake: 0.4 });
  const shooter = match.combatants[0];
  Object.assign(shooter, { basic: 0, x: 0, z: 7 });
  const advance = (ticks) => {
    for (let i = 0; i < ticks; i++) match.step();
  };
  const shots = () => match.actions.filter((a) => a.slot === 0 && a.skill === 'basic');
  return { match, shooter, advance, shots };
}

test('each successful cast accelerates actual basic shots and their animation cue by up to three stacks', () => {
  const base = HEROES.vallet.cooldown;
  for (const [stacks, interval] of [
    [0, base],
    [1, 27],
    [2, 22],
    [3, 18],
  ]) {
    const { match, shooter, advance, shots } = practice();
    // Road discharges would stun the shooter and shift the shot timing under test.
    shooter.respawnInvulnerableUntil = Infinity;
    if (stacks >= 1) assert.ok(match.cast(0, 0, 'wagon'));
    // A skill pressed during a cast time waits for its release (docs/architecture/COMBAT.md#스킬-입력).
    if (stacks >= 2) while (match.actions[0].releaseTick > match.tick) match.step();
    if (stacks >= 2) assert.ok(match.cast(0, 2));
    if (stacks >= 3) assert.ok(match.cast(0, 2));
    assert.equal(shooter.heroView.firingStacks, stacks);
    // Alone, the explosive round holds the basic attack until its cast gauge fills.
    if (stacks === 1) {
      advance(match.actions[0].releaseTick - 1);
      assert.equal(shots().length, 0);
      advance(1);
      assert.equal(match.homingShots.length, 1);
    }
    if (shooter.heroView.escapeTicks) {
      advance(shooter.heroView.escapeTicks - 1);
      assert.ok(shooter.jumping > 0);
      assert.equal(shots().length, 0);
    }
    advance(1);
    assert.equal(shooter.jumping, 0);
    const firstShotTick = match.tick;
    assert.equal(shooter.basic, interval);
    assert.equal(shots().at(-1).basicSpeed ?? 1, base / interval);
    assert.equal(
      match.healthChanges.some((event) => event.skill === 'basic'),
      false,
    );
    advance(5);
    const hit = match.healthChanges.find(
      (event) => event.tick > shots()[0].tick && event.skill === 'basic',
    );
    assert.equal(hit?.amount, -Math.round(HEROES.vallet.basicAttack * 0.905));
    advance(interval - 6);
    assert.equal(shots().length, 1);
    advance(1);
    assert.deepEqual(
      shots().map((a) => a.tick),
      [firstShotTick, firstShotTick + interval],
    );
  }
});

test('a real cast speeds up the remaining recovery; invalid input, cooldown and basic hits grant no stacks', () => {
  const { match, shooter, advance, shots } = practice();
  advance(11);
  const remaining = shooter.basic;
  assert.equal(remaining, 24);
  assert.equal(match.cast(0, 0, 1), false);
  assert.equal(match.cast(0, 3, { dx: 1, dz: 0 }), false);
  assert.equal(shooter.basic, remaining);
  assert.equal(shooter.heroView.firingStacks, 0);
  assert.ok(match.cast(0, 0, 'wagon'));
  assert.equal(match.cast(0, 0, 'wagon'), false);
  assert.equal(shooter.heroView.firingStacks, 1);
  assert.equal(shooter.basic, 20);
  advance(20);
  assert.equal(shots().at(-1).tick, 31);
  assert.equal(shooter.heroView.firingStacks, 1);
});

test('casting at the cap refreshes three seconds; automatic landing does not refresh it', () => {
  const { match, shooter, advance } = practice();
  assert.ok(match.cast(0, 0, 'wagon'));
  shooter.rage = 100;
  assert.ok(match.cast(0, 3, { dx: 1, dz: 0 }));
  advance(RAID_HZ + 1);
  assert.ok(match.cast(0, 1, { dx: 1, dz: 0 }));
  assert.equal(shooter.heroView.firingStacks, 3);
  advance(6);
  assert.ok(match.cast(0, 2));
  advance(3 * RAID_HZ - 1);
  assert.equal(shooter.heroView.escapeTicks, 0);
  assert.equal(shooter.heroView.firingStacks, 3);
  const remaining = 10;
  shooter.basic = remaining;
  advance(1);
  assert.equal(shooter.heroView.firingStacks, 0);
  assert.equal(shooter.basic, Math.ceil((remaining * HEROES.vallet.cooldown) / 18) - 1);
});

test('knockout clears the firing bonus and escape state before respawn', () => {
  const { match, shooter, advance, shots } = practice();
  const enemy = match.combatants[2];
  Object.assign(enemy, { x: 0, z: 5 });
  shooter.hp = 1;
  assert.ok(match.cast(0, 2));
  assert.ok(match.cast(2, 1, 0));
  advance(1);
  assert.ok(shooter.respawn);
  assert.equal(shooter.heroView.firingStacks, 0);
  assert.equal(shooter.heroView.escapeTicks, 0);
  shooter.respawn = 1;
  advance(1);
  Object.assign(shooter, { x: 0, z: 7, basic: 0 });
  advance(1);
  assert.equal(shooter.basic, HEROES.vallet.cooldown);
  assert.equal(shots().at(-1).basicSpeed, undefined);
});
