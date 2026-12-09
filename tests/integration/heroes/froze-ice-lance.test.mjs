import assert from 'node:assert/strict';
import test from 'node:test';
import { raidChampionDamage } from '../../../src/content/raid/balance/defenses.ts';
import { lightningAffinity } from '../../../src/game/heroes/jade/tuning.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { wagonContact } from '../../../src/game/raid/arena/wagon.ts';

function stage(match = new RaidMatch(['froze', 'rime', 'elfprince', 'rime'])) {
  for (const r of match.combatants)
    Object.assign(r, { x: 0, z: [0, 0, 9, 3][r.slot], basic: 1000, brake: 0.4, appliedBrake: 0.4 });
  return match;
}

function untilRelease(match) {
  const release = match.actions.at(-1).releaseTick;
  while (match.tick < release) match.step();
}

function untilImpact(match) {
  for (let i = 0; i < 40 && match.homingShots[0]?.impactTick == null; i++) match.step();
  const shot = match.homingShots[0];
  assert.equal(shot?.impactTick, match.tick);
  return shot;
}

test('Ice Lance spends one crystal on a valid throw, passes a nearer rival and chills only on arrival', () => {
  const match = stage();
  const [caster, , target, other] = match.combatants;
  const hp = target.hp;
  target.z = 13;
  for (const aim of [target.slot, 1, -1, { dx: 0, dz: 1 }])
    assert.equal(match.cast(0, 0, aim), false);
  assert.equal(caster.heroView.iceCrystals, 5);
  assert.equal(caster.cooldowns[0], 0);
  assert.equal(match.homingShots.length, 0);

  target.z = 9;
  assert.ok(match.cast(0, 0, target.slot));
  assert.equal(caster.heroView.iceCrystals, 4);
  assert.equal(caster.cooldowns[0], 0, 'Ice Lance has no cooldown: crystals pace it');
  assert.equal(match.homingShots.length, 0);
  untilRelease(match);
  const shot = match.homingShots[0];
  const from = structuredClone(shot);
  const half = raidEffectSpace.homing.sample(shot, match.combatants, match.tick, 0.5);
  assert.ok(half.z > shot.z && half.z < shot.z + shot.metersPerTick);
  assert.deepEqual(shot, from, 'render prediction leaves the launch untouched');
  assert.ok(match.cast(0, 1, target.slot), 'Ice Blink can follow the throw');
  const otherHp = other.hp;
  match.step();
  assert.equal(target.hp, hp, 'Ice Blink finds no frostbite before the lance arrives');
  assert.equal(caster.lastStrike, null);
  target.x = 4;
  assert.ok(match.jump(target.slot));
  while (shot.impactTick === null && match.tick < 40) {
    assert.equal(target.hp, hp);
    assert.equal(target.slowed, 0);
    match.step();
  }
  assert.equal(shot.impactTick, match.tick);
  assert.equal(shot.x, target.x);
  assert.ok(shot.height > 1, 'flight follows the jumping target');
  assert.equal(other.hp, otherHp);
  assert.equal(target.hp, hp - raidChampionDamage(target.hero, 'magic', 261));
  assert.equal(target.slows[0].percent, 6);
  assert.equal(target.slowed, 30);
  assert.equal(caster.lastStrike, target.slot);
  match.step();
  assert.equal(match.homingShots.length, 0);
});

test('a late Ice Shield blocks the arriving lance and frostbite, while the wagon receives one designated hit', () => {
  const match = stage();
  const [caster, , target] = match.combatants;
  const hp = target.hp;
  assert.ok(match.cast(0, 0, target.slot));
  untilRelease(match);
  assert.ok(match.cast(target.slot, 2), 'the borrowed Froze kit raises the shield after launch');
  untilImpact(match);
  assert.equal(target.heroView.guardUntil, 0);
  assert.equal(target.hp, hp);
  assert.equal(target.slowed, 0);
  assert.ok(match.cast(0, 1, target.slot));
  match.step();
  assert.equal(target.hp, hp, 'blocked hits cannot prime Ice Blink');
  assert.equal(caster.heroView.iceCrystals, 2);

  const cart = stage();
  assert.ok(cart.cast(0, 0, 'wagon'));
  cart.step();
  assert.equal(cart.damage[0], 0);
  const contact = untilImpact(cart);
  const hull = wagonContact(contact.previous, cart.tick);
  assert.deepEqual([contact.x, contact.z, contact.height], [hull.x, hull.z, 1.8]);
  assert.equal(cart.damage[0], 261);
  assert.equal(cart.combatants[0].lastStrike, 'wagon');
  cart.step();
  assert.equal(cart.homingShots.length, 0);
  assert.equal(cart.damage[0], 261);
});

test('a launched lance survives its caster and drops a knocked-out target without switching slots', () => {
  for (const victim of [0, 2]) {
    const match = stage();
    const [caster, , target] = match.combatants;
    assert.ok(match.cast(0, 0, target.slot));
    untilRelease(match);
    const hp = target.hp;
    const killer = victim === 2 ? 1 : 3;
    match.combatants[killer].z = match.combatants[victim].z - 0.8;
    match.combatants[victim].hp = 1;
    assert.ok(match.cast(killer, 1, victim));
    match.step();
    assert.ok(match.combatants[victim].respawn);
    if (victim === 2) {
      assert.equal(match.homingShots.length, 0);
      assert.equal(caster.lastStrike, null);
    } else {
      assert.equal(match.homingShots.length, 1);
      untilImpact(match);
      assert.equal(target.hp, hp - raidChampionDamage(target.hero, 'magic', 261));
    }
  }
});

test('a second cast can launch while the first target runs outside cast range', () => {
  const match = stage();
  const [caster, , first, second] = match.combatants;
  caster.z = -5;
  Object.assign(first, { z: 6.8, brake: 0, appliedBrake: 0 });
  const hp = [first.hp, second.hp];
  assert.ok(match.cast(0, 0, first.slot));
  for (let i = 0; i < 15; i++) match.step();
  assert.ok(first.z - caster.z > 12);
  assert.equal(first.hp, hp[0]);
  assert.ok(match.cast(0, 0, second.slot));
  assert.equal(match.homingShots.length, 1);
  untilRelease(match);
  assert.deepEqual(
    match.homingShots.map((s) => [s.launchTick, s.target]),
    [
      [4, first.slot],
      [19, second.slot],
    ],
  );
  for (let i = 0; i < 15; i++) match.step();
  assert.equal(first.hp, hp[0] - raidChampionDamage(first.hero, 'magic', 261));
  assert.equal(second.hp, hp[1] - raidChampionDamage(second.hero, 'magic', 261));
  assert.equal(caster.heroView.iceCrystals, 3);
  assert.equal(match.homingShots.length, 0);
});

test('host and peer replay each moving Ice Lance pose and apply the same single hit', () => {
  const seats = ['froze', 'jade', 'rildin', 'rime'].map((hero, i) => ({ actor: i + 1, hero }));
  const host = new RaidRound(seats);
  const peer = new RaidRound(seats);
  stage(host.match);
  stage(peer.match);
  const target = host.slot(2);
  const hp = host.match.combatants[target].hp;
  assert.ok(host.enqueue(1, { seq: 1, action: 'cast', payload: { skill: 0, target } }));
  assert.ok(host.enqueue(2, { seq: 1, action: 'move', payload: { side: 1, brake: 0.4 } }));
  let impact = 0;
  for (let i = 0; i < 30; i++) {
    const batch = host.advance(1);
    if (i === 0) assert.equal(batch.frames[0].length, 2);
    assert.ok(peer.replay(batch));
    assert.deepEqual(peer.match.homingShots, host.match.homingShots);
    assert.deepEqual(peer.match.combatants, host.match.combatants);
    if (host.match.homingShots[0]?.impactTick === host.match.tick) impact++;
  }
  assert.equal(impact, 1);
  assert.equal(
    host.match.combatants[target].hp,
    hp - raidChampionDamage(host.match.combatants[target].hero, 'magic', 261, lightningAffinity),
  );
  assert.equal(peer.match.homingShots.length, 0);
});

test('a second Ice Lance pressed before the first leaves the hand is held and thrown on its release', () => {
  const match = stage();
  const [caster, , target] = match.combatants;
  assert.ok(match.cast(0, 0, target.slot));
  const release = match.actions.at(-1).releaseTick;
  assert.ok(match.cast(0, 0, target.slot), 'the early press is taken');
  assert.equal(match.bufferedCast(0)?.skill, 0);
  assert.equal(caster.heroView.iceCrystals, 4, 'a held press spends nothing yet');
  untilRelease(match);
  assert.equal(match.tick, release);
  assert.equal(match.homingShots.length, 1, 'the first lance flies');
  assert.equal(match.bufferedCast(0), null, 'the held press cast on the same tick');
  assert.equal(caster.heroView.iceCrystals, 3);
  untilRelease(match);
  assert.equal(match.homingShots.length, 2, 'and its lance follows');
});

test('Ice Blink pressed during the throw waits for the lance instead of cancelling it', () => {
  const match = stage();
  const [caster, , target] = match.combatants;
  assert.ok(match.cast(0, 0, target.slot));
  const lance = match.actions.at(-1);
  assert.ok(match.cast(0, 1, target.slot), 'the blink is held');
  untilRelease(match);
  assert.equal(lance.cancelledAt, undefined, 'the lance was not cancelled');
  assert.equal(match.homingShots.length, 1);
  assert.equal(match.bufferedCast(0), null);
  assert.equal(caster.heroView.iceCrystals, 2, 'lance and blink both spent');
});

test('Lance, Blink, Blink spends all five crystals in well under a second', () => {
  const combo = stage();
  const [froze, , rival] = combo.combatants;
  const hp = rival.hp;
  assert.ok(combo.cast(0, 0, rival.slot));
  untilImpact(combo);
  combo.step();
  assert.ok(rival.hp < hp, 'the lance lands and chills');
  const chilled = rival.hp;
  const start = combo.tick;
  assert.ok(combo.cast(0, 1, rival.slot), 'first Ice Blink');
  combo.step();
  assert.ok(rival.hp < chilled, 'the blink bursts on the chilled rival');
  assert.ok(combo.cast(0, 1, rival.slot), 'the second blink is pressed at once and held');
  for (let i = 0; i < 10 && froze.heroView.iceCrystals; i++) combo.step();
  assert.equal(froze.heroView.iceCrystals, 0, 'Lance, Blink, Blink spends exactly five crystals');
  assert.ok(combo.tick - start <= 7, 'the second blink follows within a quarter second');
});

test('Ice Blink has no cooldown: its brief recovery holds the next skill instead', () => {
  const match = stage();
  const [caster, , target] = match.combatants;
  assert.ok(match.cast(0, 1, target.slot));
  assert.equal(caster.cooldowns[1], 0, 'no cooldown to show');
  assert.ok(match.cast(0, 0, target.slot), 'a lance pressed during the recovery is held');
  assert.equal(match.bufferedCast(0)?.skill, 0);
  for (let i = 0; i < 5; i++) match.step();
  assert.equal(match.bufferedCast(0)?.skill, 0, 'still recovering');
  match.step();
  assert.equal(match.bufferedCast(0), null, 'the lance follows the moment the recovery ends');
  assert.equal(caster.heroView.iceCrystals, 2);
});

test('a press long before a cooldown ends is refused, and one just before it casts on time', () => {
  const match = stage();
  const [caster] = match.combatants;
  assert.ok(match.cast(0, 2), 'Ice Shield');
  match.step();
  assert.equal(match.cast(0, 2), false, 'seconds before its cooldown ends, the press is refused');
  caster.cooldowns[2] = 5;
  assert.ok(match.cast(0, 2), 'five ticks early is within the buffer');
  for (let i = 0; i < 4; i++) match.step();
  assert.equal(match.bufferedCast(0)?.skill, 2);
  match.step();
  assert.equal(match.bufferedCast(0), null);
  assert.ok(caster.cooldowns[2] > 5, 'the held shield cast the moment its cooldown ended');
});
