import assert from 'node:assert/strict';
import test from 'node:test';
import { raidChampionDamage } from '../../../src/content/raid/balance/defenses.ts';
import { HEROES, RAID_HZ, RaidMatch } from '../../../src/game/raid/raid-match.ts';

function encounter(hero = 'abyss') {
  const match = new RaidMatch([hero, 'jade', 'hammer', 'kali']);
  for (const runner of match.combatants)
    Object.assign(runner, { basic: 10000, x: 0, z: 0, brake: 0.4, appliedBrake: 0.4 });
  match.combatants[3].z = -10;
  return match;
}

function advance(match, ticks) {
  for (let i = 0; i < ticks; i++) match.step();
}

test('Sacrifice checks a 2.5m inclusive radius at spell impact before barriers and leaves basics unchanged', () => {
  const spellDamage = HEROES.abyss.power * 2.4;
  for (const [x, scale] of [
    [2.5, 1.25],
    [2.51, 1],
  ]) {
    const match = encounter();
    const [caster, , target] = match.combatants;
    target.x = x;
    target.barrier = { amount: 10, until: 100 };
    assert.ok(match.cast(0, 0, { dx: 1, dz: 0 }));
    advance(match, match.actions.at(-1).releaseTick + 10);
    assert.equal(
      HEROES.hammer.hp - target.hp,
      raidChampionDamage(target.hero, 'magic', spellDamage * scale) - 10,
    );
    assert.equal(match.healthChanges.filter((h) => h.target === target.slot).length, 1);
    const afterSpell = target.hp;
    Object.assign(target, { x: 0, z: 3 });
    caster.basic = 0;
    match.step();
    assert.equal(target.hp, afterSpell);
    advance(
      match,
      match.actions.findLast((cue) => cue.slot === 0 && cue.skill === 'basic').releaseTick -
        match.tick,
    );
    advance(match, 4);
    assert.equal(
      afterSpell - target.hp,
      raidChampionDamage(target.hero, 'unconfirmed', HEROES.abyss.basicAttack),
    );
  }
});

test('the delayed Distortion uses the current distance from Abyss to each victim, not the field centre', () => {
  const match = encounter();
  const [caster, , near, far] = match.combatants;
  caster.x = -5;
  near.x = 2;
  Object.assign(far, { x: -1.1, z: 0 });
  assert.ok(match.cast(0, 1, { x: 0, z: 6 }));
  advance(match, RAID_HZ - 1);
  caster.x = 2;
  match.step();
  assert.equal(HEROES.hammer.hp - near.hp, raidChampionDamage(near.hero, 'magic', 326.25));
  assert.equal(HEROES.kali.hp - far.hp, raidChampionDamage(far.hero, 'magic', 261));
});

test('the wagon is eligible and an archived runner keeps its borrowed spell damage at either distance', () => {
  for (const [hero, z, expected] of [
    ['abyss', 7, 261],
    ['abyss', 6.5, 209],
    ['dwight', 7, 261],
    ['dwight', 6.5, 261],
  ]) {
    const match = encounter(hero);
    match.combatants[0].z = z;
    assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
    advance(match, (match.actions.at(-1).releaseTick ?? 0) + 12);
    assert.equal(match.damage[0], expected);
  }
});

test('an orb still in flight after knockout loses Sacrifice and the passive returns on respawn', () => {
  const match = encounter();
  const [caster, , target, killer] = match.combatants;
  caster.hp = 1;
  target.x = 4;
  Object.assign(killer, { x: 0, z: 1 });
  assert.ok(match.cast(0, 0, { dx: 1, dz: 0 }));
  advance(match, match.actions.at(-1).releaseTick);
  assert.ok(match.cast(killer.slot, 0));
  match.step();
  assert.ok(caster.respawn);
  advance(match, 10);
  assert.equal(
    HEROES.hammer.hp - target.hp,
    raidChampionDamage(target.hero, 'magic', HEROES.abyss.power * 2.4),
  );
  advance(match, caster.respawn);
  assert.equal(caster.respawn, 0);
  Object.assign(caster, { x: 0, z: 0, brake: 0.4, appliedBrake: 0.4 });
  target.x = 1.5;
  const pulseStart = match.tick;
  assert.ok(match.cast(0, 2));
  advance(match, RAID_HZ / 2);
  assert.equal(
    -match.healthChanges
      .filter(
        (hit) =>
          hit.tick > pulseStart &&
          hit.from === caster.slot &&
          hit.target === target.slot &&
          hit.skill === 2,
      )
      .reduce((total, hit) => total + hit.amount, 0),
    raidChampionDamage(target.hero, 'magic', 1.2 * HEROES.abyss.power * 1.25),
  );
});
