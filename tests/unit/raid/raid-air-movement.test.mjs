import { resolveCombatJump, combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { HEROES, heroDefinition } from '../../../src/game/heroes/hero-catalog.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { PAWN_JUMP_BEHAVIOR } from '../../../src/game/pawn/movement/air-movement.ts';
import { hasAirJump, isJetFiring } from '../../../src/game/combat/movement/air-movement.ts';
import { RAID_JUMP_TICKS } from '../../../src/game/raid/movement/air-movement.ts';
import { hofTuning } from '../../../src/game/heroes/hof/tuning.ts';

const JET_CAPACITY = hofTuning.jet.capacity;

function practice(hero) {
  const match = new RaidMatch(hero);
  for (const r of match.combatants) r.basic = 1000;
  return {
    match,
    r: match.combatants[0],
    step(n) {
      for (let i = 0; i < n; i++) match.step();
    },
  };
}

test('Longshot jumps again from the current height once per landing and rolls after landing', () => {
  const { match, r, step } = practice('longshot');
  assert.ok(match.jump(0));
  step(11);
  const apex = combatantHeight(r);
  assert.ok(Math.abs(apex - 3.2) < 1e-6);
  assert.ok(match.jump(0));
  assert.equal(combatantHeight(r), apex);
  assert.equal(match.jump(0), false);
  step(11);
  assert.ok(Math.abs(combatantHeight(r) - 2 * apex) < 1e-6);
  step(30);
  assert.equal(r.air, null);
  assert.ok(match.jump(0));
  step(7);
  assert.ok(match.jump(0));
  step(2);
  assert.ok(combatantHeight(r) > 0);
  assert.equal(match.cast(0, 2), false);
  while (r.air) step(1);
  assert.ok(match.move(0, 1, 0));
  assert.ok(match.cast(0, 2));
  assert.equal(r.air, null);
  assert.equal(combatantHeight(r), 0);
  assert.equal(match.jump(0), false);
  const normal = practice('hammer');
  assert.ok(normal.match.jump(0));
  assert.equal(normal.match.jump(0), false);
});

test('a jump profile can grant three jumps and resets the count after landing', () => {
  const { match, r, step } = practice('hammer');
  Object.assign(r, { [PAWN_JUMP_BEHAVIOR]: resolveCombatJump({ maxJumps: 3 }, r.tickRate) });
  assert.equal(hasAirJump(r), false);
  for (let used = 1; used <= 3; used++) {
    assert.ok(match.jump(0));
    step(RAID_JUMP_TICKS / 2);
    assert.equal(hasAirJump(r), used < 3);
  }
  assert.equal(match.jump(0), false);
  assert.ok(Math.abs(combatantHeight(r) - 9.6) < 1e-6);
  while (r.air) step(1);
  assert.ok(match.jump(0));
  assert.equal(hasAirJump(r), true);
});

test('Alice and Kaiken use one jump, with input disabled while their ultimate is active', () => {
  for (const hero of ['alice', 'kaiken']) {
    assert.equal(heroDefinition(hero).jump, undefined);
    const { match, r, step } = practice(hero);
    assert.ok(match.jump(0));
    assert.equal(match.jump(0), false);
    step(RAID_JUMP_TICKS);
    r.rage = 100;
    assert.ok(match.cast(0, 3));
    assert.ok(hero === 'alice' ? r.heroView.orbTicks : r.spinTicks);
    assert.equal(match.jump(0), false);
    while (r.heroView.orbTicks || r.spinTicks) step(1);
    assert.ok(match.jump(0));
  }
});

test('a spin only blocks jumping when the skill requests it', () => {
  const { match, r } = practice('hammer');
  assert.ok(match.cast(0, 2));
  assert.ok(r.spinTicks);
  assert.ok(match.jump(0));
});

test('Goblin borrows Hof’s skills and keeps a single regular jump', () => {
  const { match, r } = practice('goblin');
  assert.equal(r.jetFuel, undefined);
  assert.ok(match.jump(0, true));
  assert.equal(r.air, null);
  assert.equal(match.jump(0), false);
});

test('Rolling Shot reaches the double-jump apex', () => {
  const current = practice('longshot');
  const { match, r, step } = current;
  assert.ok(match.jump(0));
  step(RAID_JUMP_TICKS / 2);
  assert.ok(match.jump(0));
  step(RAID_JUMP_TICKS / 2);
  const doubleJumpApex = combatantHeight(r);
  while (r.air) step(1);

  function rollingShotApex({ match, r, step }, height = combatantHeight) {
    assert.ok(match.cast(0, 2));
    let peak = height(r);
    const ticks = r.dash.ticks;
    for (let i = 0; i < ticks; i++) {
      peak = Math.max(peak, height(r, 0.5));
      step(1);
      peak = Math.max(peak, height(r));
    }
    assert.equal(r.dash, null);
    assert.equal(height(r), 0);
    return peak;
  }

  assert.ok(Math.abs(rollingShotApex(current) - doubleJumpApex) < 1e-6);
});

test('Rolling Shot rises and falls continuously', () => {
  const current = practice('longshot');
  assert.ok(current.match.cast(0, 2));
  const samples = [];
  for (let tick = 0; tick <= 36; tick++) {
    samples.push(combatantHeight(current.r));
    current.step(1);
  }
  assert.ok(samples[8] > 0 && samples[8] < samples[12]);
  assert.ok(samples[12] < samples[18] && samples[18] > samples[22]);
  assert.ok(samples[22] > samples[29] && samples[29] > samples[35]);
  assert.equal(samples[36], 0);
  assert.ok(samples[18] - samples[17] < samples[12] - samples[11]);
  assert.ok(samples[35] - samples[36] < samples[29] - samples[30]);
});

test('Hof spends fuel only under thrust, can release and resume, and refills on the ground', () => {
  const { match, r, step } = practice('hof');
  assert.ok(match.jump(0, true));
  step(16);
  assert.ok(r.jetFuel < JET_CAPACITY && r.jetFuel > 0);
  assert.equal(isJetFiring(r), true);
  assert.ok(match.jump(0, false));
  assert.equal(isJetFiring(r), false);
  const released = r.jetFuel;
  step(6);
  assert.equal(r.jetFuel, released);
  assert.ok(match.jump(0, true));
  step(released);
  assert.equal(r.jetFuel, 0);
  assert.equal(combatantHeight(r), 5);
  assert.equal(match.jump(0, true), false);
  while (r.air) step(1);
  assert.equal(combatantHeight(r), 0);
  assert.equal(r.jetFuel, 0);
  step(119);
  assert.equal(r.jetFuel, 59.5);
  step(2);
  assert.equal(r.jetFuel, JET_CAPACITY);
  assert.ok(match.jump(0, true));
  step(15);
  r.stunned = 6;
  step(1);
  assert.equal(r.air.thrust, false);
  const fuel = r.jetFuel;
  step(4);
  assert.equal(r.jetFuel, fuel);
});

test('host and peer replay held jet, release and both jump presses on the same ticks', () => {
  const seats = [
    { actor: 1, hero: 'hof' },
    { actor: 2, hero: 'longshot' },
  ];
  const host = new RaidRound(seats),
    peer = new RaidRound(seats);
  for (let tick = 0; tick < 35; tick++) {
    if (tick === 0 || tick === 12) assert.ok(host.enqueue(2, { seq: tick + 1, action: 'jump' }));
    if (tick === 0 || tick === 18 || tick === 24)
      assert.ok(host.enqueue(1, { seq: tick + 1, action: 'jump', payload: tick !== 18 }));
    assert.ok(peer.replay(JSON.parse(JSON.stringify(host.advance(1)))));
    for (const slot of [0, 2]) {
      const a = host.match.combatants[slot],
        b = peer.match.combatants[slot];
      assert.deepEqual(a.air, b.air);
      assert.equal(a.jetFuel, b.jetFuel);
    }
    if (tick === 17) assert.ok(host.match.combatants[0].jetFuel < JET_CAPACITY);
    if (tick === 12) assert.ok(host.match.combatants[2].air.second);
  }
});

test('rated basic ranges and published landing, rain, installation and spin radii reach the preview', () => {
  assert.deepEqual(
    ['hammer', 'magnus', 'kaiken', 'vallet', 'longshot', 'freesia'].map((h) => HEROES[h].reach),
    [3.5, 3.8, 4.5, 9, 11, 8],
  );
  for (const [hero, skill, range, radius] of [
    ['hammer', 1, 13, 2.5],
    ['longshot', 1, 13, 3],
    ['kaiken', 3, 4, 4],
    // A turret reaches half the guide's "범위 20/16/14m".
    ['hof', 0, 6, 10],
    ['hof', 1, 6, 8],
    ['hof', 2, 6, 7],
  ])
    assert.deepEqual(new RaidMatch(hero).skillRange(0, skill), { range, radius });
});
