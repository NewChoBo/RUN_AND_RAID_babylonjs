import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch, RAID_HZ } from '../../../src/game/raid/raid-match.ts';
import { raidGroundPointAfter } from '../../../src/game/raid/movement/runner-motion.ts';
import { driveRaidBots } from '../../../src/game/raid/bots/raid-bots.ts';
import { applyAuthoredCrowdControl, confuse } from '../../../src/game/combat/crowd-control.ts';
import { pawnConditions } from '../../../src/game/combat/pawn-feedback.ts';
import { combatStatusEntries } from '../../../src/presentation/combat/hud/combat-status.ts';
import { withoutRegeneration } from '../../support/regeneration.mjs';
import { advance } from '../../support/match.mjs';

function arena(hero, rival = 'abyss') {
  const match = withoutRegeneration(new RaidMatch([hero, 'jade', rival, 'longshot']));
  for (const r of match.combatants)
    Object.assign(r, { basic: 10000, x: 0, z: 0, brake: 0.4, appliedBrake: 0.4 });
  match.combatants[2].z = 3;
  match.combatants[3].x = 6;
  return match;
}
const confuseSlot = (match, slot, ticks = RAID_HZ) =>
  applyAuthoredCrowdControl(match.combatants[slot], [confuse(ticks)], match.tick, null);

test('confusion lasts its duration, shows as a status and blocks skills and basic attacks', () => {
  const match = arena('hammer');
  const [hammer, , rival] = match.combatants;
  const interruptions = hammer.castInterruptions;
  confuseSlot(match, 0);
  assert.equal(hammer.confused, RAID_HZ);
  assert.equal(hammer.castInterruptions, interruptions + 1);
  assert.equal(pawnConditions(match, hammer).confuse, RAID_HZ);
  assert.deepEqual(
    combatStatusEntries(match, hammer).map(({ label, ticks }) => [label, ticks]),
    [['confused', RAID_HZ]],
  );
  hammer.basic = 0;
  const hp = rival.hp;
  assert.equal(match.cast(0, 0, 2), false);
  advance(match, RAID_HZ - 1);
  assert.equal(hammer.confused, 1);
  assert.equal(rival.hp, hp, 'a confused body neither casts nor swings');
  advance(match, 1);
  assert.equal(hammer.confused, 0);
  assert.deepEqual(combatStatusEntries(match, hammer), []);
});

test('confusion interrupts a cast in progress', () => {
  const struck = (confused) => {
    const match = arena('hammer');
    const rival = match.combatants[2];
    const hp = rival.hp;
    assert.ok(match.cast(0, 0));
    match.step();
    if (confused) confuseSlot(match, 0);
    advance(match, 2 * RAID_HZ);
    return hp - rival.hp;
  };
  assert.ok(struck(false) > 0);
  assert.equal(struck(true), 0);
});

test('control immunity blocks the confusion a hit carries', () => {
  for (const guarded of [false, true]) {
    const match = arena('vallet');
    const rival = match.combatants[2];
    Object.assign(rival, { x: 0, z: 1 });
    if (guarded) rival.controlGuardUntil = match.tick + 10 * RAID_HZ;
    const hp = rival.hp;
    assert.ok(match.cast(0, 2));
    assert.ok(match.cast(0, 2));
    while (match.combatants[0].heroView.escapeTicks) advance(match, 1);
    advance(match, 1);
    assert.ok(rival.hp < hp);
    assert.equal(rival.confused > 0, !guarded);
  }
});

test("Vallet's landing confuses for one second, at any tick rate", () => {
  const match = arena('vallet');
  const rival = match.combatants[2];
  Object.assign(rival, { x: 0, z: 1 });
  assert.ok(match.cast(0, 2));
  advance(match, 5);
  assert.equal(rival.confused, 0);
  assert.ok(match.cast(0, 2), 'the second press lands');
  let longest = 0;
  let ticks = 0;
  for (let i = 0; i < 2 * RAID_HZ; i++) {
    match.step();
    longest = Math.max(longest, rival.confused);
    if (rival.confused) ticks++;
  }
  assert.ok(Math.abs(longest - RAID_HZ) <= 1);
  assert.ok(Math.abs(ticks - RAID_HZ) <= 1);

  const doubled = { confused: 0, castInterruptions: 0, slows: [] };
  applyAuthoredCrowdControl(doubled, [confuse(30)], 0, null, 60);
  assert.equal(doubled.confused, 60);
});

test("Freesia's decoy confuses those its burst catches", () => {
  const match = arena('freesia');
  const [freesia, , rival, far] = match.combatants;
  Object.assign(rival, { x: 0, z: 1 });
  const hp = rival.hp;
  assert.ok(match.cast(0, 2));
  const decoy = freesia.heroView.decoy;
  advance(match, decoy.until - match.tick - 1);
  assert.equal(rival.confused, 0);
  // The decoy stays on the road, which slides back under the runners.
  Object.assign(rival, raidGroundPointAfter(decoy, decoy.until - decoy.tick));
  let longest = 0;
  for (let i = 0; i < 4; i++) {
    match.step();
    longest = Math.max(longest, rival.confused);
  }
  assert.ok(rival.hp < hp);
  assert.ok(Math.abs(longest - RAID_HZ) <= 1);
  assert.equal(far.confused, 0);
});

test('a confused body stays where it is in two identical runs and then obeys its controls again', () => {
  const run = () => {
    const match = arena('longshot');
    const [runner] = match.combatants;
    assert.ok(match.move(0, 1, 0));
    advance(match, 3);
    confuseSlot(match, 0);
    const held = { x: runner.x, z: runner.z };
    const path = [];
    for (let i = 0; i < RAID_HZ; i++) {
      if (i === 10) assert.ok(match.move(0, -1, 0), 'steering sent while confused is kept');
      match.step();
      path.push([runner.x, runner.z]);
    }
    assert.deepEqual(path.at(-1), [held.x, held.z]);
    advance(match, 5);
    assert.ok(runner.x < held.x);
    path.push([runner.x, runner.z]);
    return path;
  };
  assert.deepEqual(run(), run());
});

test('a confused bot keeps running and sends no cast', () => {
  const match = new RaidMatch(['hammer', 'jade', 'abyss', 'vallet']);
  const casts = [];
  const send = (slot, action, payload) => {
    if (action === 'cast' && match.combatants[slot].confused) casts.push(slot);
    if (action === 'move') return match.move(slot, payload.side, payload.brake, payload.yaw);
    if (action === 'jump') return match.jump(slot, payload);
    if (action === 'cast') return match.cast(slot, payload.skill, payload.target ?? payload.point);
    return true;
  };
  for (let tick = 0; tick < 12 * RAID_HZ; tick++) {
    if (tick % (2 * RAID_HZ) === RAID_HZ) for (const slot of [0, 1, 2, 3]) confuseSlot(match, slot);
    driveRaidBots(match, send, new Set());
    match.step();
  }
  assert.deepEqual(casts, []);
  for (const r of match.combatants) {
    assert.ok(Number.isFinite(r.x) && Number.isFinite(r.z));
    assert.equal(r.confused, 0);
  }
});
