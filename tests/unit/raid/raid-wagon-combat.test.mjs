import assert from 'node:assert/strict';
import test from 'node:test';
import { arrowRain } from '../../../src/game/heroes/longshot/tuning.ts';
import { championDamage } from '../../../src/content/combat/hero-defenses.ts';
import { HEROES } from '../../../src/game/heroes/hero-catalog.ts';
import { RaidMatch, raidRoadTravel } from '../../../src/game/raid/raid-match.ts';
import { planarDistance } from '../../../src/shared/math.ts';
import { RAID_HZ } from '../../../src/game/raid/raid-rules.ts';
import { inRaidSight } from '../../../src/game/raid/movement/raid-sight.ts';
import { wagonCenter, wagonContact } from '../../../src/game/raid/arena/wagon.ts';
import { WAGON_BODY } from '../../../src/game/structures/wagon.ts';

function practice(hero, playerAspect) {
  const match = new RaidMatch(hero, playerAspect);
  for (const runner of match.combatants)
    Object.assign(runner, { basic: 10000, brake: 0.4, appliedBrake: 0.4, z: -30 });
  return match;
}

test('a frontal slash and a basic reach the wagon flank when its nearest corner lies outside their cone', () => {
  const match = practice('rildin');
  const runner = match.combatants[0];
  const center = wagonCenter(0);
  runner.x = center.x - WAGON_BODY.halfWidth - 1.6;
  runner.z = center.z - WAGON_BODY.halfDepth - 1;
  const closest = wagonContact(runner, 0);
  assert.ok(closest.z - runner.z < closest.x - runner.x);
  assert.ok(planarDistance(runner, center) > HEROES.rildin.reach);
  assert.equal(match.previewSkill(0, 0, null).count, 1);
  assert.ok(match.cast(0, 0));
  match.step();
  const basic = match.actions.find((action) => action.skill === 'basic');
  while (match.tick < basic.releaseTick) match.step();
  assert.equal(match.damage[0], 36 + Math.round(HEROES.rildin.basicAttack * 0.905));
  assert.equal(basic.to.x, closest.x);
  assert.ok(basic.to.z > closest.z);
});

test('a ground cast can clip the body, while a just-clear circle misses it', () => {
  const match = practice('longshot');
  const runner = match.combatants[0];
  const center = wagonCenter(0);
  runner.z = 4;
  const { radius } = match.skillRange(0, 1);
  const near = { x: center.x - WAGON_BODY.halfWidth - radius + 0.01, z: center.z };
  assert.ok(planarDistance(center, near) > radius);
  assert.equal(match.previewSkill(0, 1, { ...near, x: near.x - 0.02 }).count, 0);
  assert.equal(match.previewSkill(0, 1, near).count, 1);
  // The selected road patch advances until the first arrows land.
  const windup = arrowRain.firstPulseTicks;
  const lead = raidRoadTravel(windup);
  assert.ok(match.cast(0, 1, { ...near, z: near.z + lead }));
  for (let tick = 1; tick < windup; tick++) match.step();
  assert.equal(runner.objectiveDamage, 0);
  match.step();
  assert.equal(runner.objectiveDamage, 34);
});

test('a sliver of wagon side on screen permits a basic only inside the visible arc and reach', () => {
  let aspect = 1.3;
  const match = practice('longshot', () => aspect);
  for (let i = 0; i < 180; i++) match.step();
  const caster = match.combatants[0];
  const center = wagonCenter(match.tick);
  caster.x = center.x - WAGON_BODY.halfWidth - 6.6;
  caster.z = 8;
  assert.equal(inRaidSight(caster, center, 2, aspect), false);
  assert.equal(inRaidSight(caster, wagonContact(caster, match.tick), 2, aspect), false);
  assert.ok(match.canTarget(0, 'wagon'));
  aspect = 0.5;
  assert.equal(match.canTarget(0, 'wagon'), false);

  aspect = 0.8;
  caster.z = 4.2;
  caster.basic = 0;
  // Only the sight and reach rules are under test; clear any road discharge stun.
  caster.stunned = 0;
  match.step();
  const impact = match.actions.find((action) => action.slot === 0 && action.skill === 'basic')?.to;
  assert.ok(impact && inRaidSight(caster, impact, 2, aspect));
  assert.ok(planarDistance(caster, impact) <= HEROES.longshot.reach);
  assert.ok(impact.z > wagonContact(caster, match.tick).z);
});

test('a projectile clips the right wheel of the shifted wagon and a parallel shot outside it misses', () => {
  for (const [offset, hits] of [
    [-0.4, true],
    [0.4, false],
  ]) {
    const match = practice('flare');
    const runner = match.combatants[0];
    // Sample the straight part of the wagon's right-hand leg for both shots.
    while (match.tick < 6 * RAID_HZ) match.step();
    const center = wagonCenter(match.tick);
    assert.ok(center.x >= 1);
    // Only the projectile path is under test; clear any road discharge stun.
    Object.assign(runner, { x: center.x + WAGON_BODY.halfWidth + offset, z: 7, stunned: 0 });
    assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
    const release = match.actions.at(-1).releaseTick;
    while (match.tick < release || match.projectiles.length) match.step();
    assert.equal(runner.objectiveDamage > 0, hits);
    if (hits) assert.equal(match.endedProjectiles[0].z, center.z - WAGON_BODY.halfDepth);
  }
});

test('the wide edge of a piercing blade can cross the body once while its centre line passes beside it', () => {
  const match = practice('swift');
  const runner = match.combatants[0];
  Object.assign(runner, { x: wagonCenter(0).x + WAGON_BODY.halfWidth + 2, z: 5 });
  assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
  while (match.projectiles.length) match.step();
  assert.equal(runner.objectiveDamage, 110);
});

test('a fireball hitting a rival beside the wagon also splashes the nearby hull once', () => {
  const match = practice('flare');
  const [caster, , rival] = match.combatants;
  // The splash reaches 1.5 m from where the fireball meets the rival.
  caster.x = rival.x = wagonCenter(0).x + WAGON_BODY.halfWidth + 0.5;
  caster.z = 5;
  rival.z = 8.4;
  const hp = rival.hp;
  assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release || match.projectiles.length) match.step();
  const [impact] = match.endedProjectiles;
  assert.ok(planarDistance(impact, wagonCenter(match.tick)) > 3);
  assert.equal(hp - rival.hp, championDamage(rival.hero, 'magic', 110));
  assert.equal(caster.objectiveDamage, 110);
});

test('Dark Blades sweeping along the rear of the carriage scores only once per dash', () => {
  const match = practice('kali');
  const caster = match.combatants[0];
  Object.assign(caster, { x: 1.4, z: 8.4, rage: 100 });
  assert.ok(match.cast(0, 3, { dx: -1, dz: 0.4 }));
  while (caster.dash) match.step();
  assert.equal(caster.objectiveDamage, 226);
});
