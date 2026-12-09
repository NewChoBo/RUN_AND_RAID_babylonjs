import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch, RAID_HZ } from '../../../src/game/raid/raid-match.ts';

function arena(hero, rival = 'abyss') {
  const match = new RaidMatch([hero, 'jade', rival, 'longshot']);
  for (const r of match.combatants)
    Object.assign(r, { basic: 10000, x: 0, z: 0, brake: 0.4, appliedBrake: 0.4 });
  match.combatants[2].z = 4;
  match.combatants[3].x = 6;
  return match;
}
const advance = (match, n) => {
  for (let i = 0; i < n; i++) match.step();
};
const burnHits = (match, target) =>
  match.healthChanges.filter((h) => h.target === target && h.lingering && h.amount < 0);

test('a burn goes out when the one who lit it falls, and never lands in a burst on revival', () => {
  const m = arena('flare', 'longshot');
  const [flare, , rival] = m.combatants;
  assert.ok(m.cast(0, 2, 2));
  m.step();
  assert.equal(flare.afflictions.length, 1);
  // The rival's arrows put Flare down before the first burn tick.
  flare.hp = 1;
  rival.rage = 100;
  assert.ok(m.cast(2, 0, { dx: 0, dz: -1 }));
  for (let i = 0; i < 20 && !flare.respawn; i++) m.step();
  assert.ok(flare.respawn, 'Flare is down');
  assert.equal(flare.afflictions.length, 0, 'the burn went out with her');
  let burns = 0;
  while (flare.respawn) {
    m.step();
    burns += burnHits(m, rival.slot).filter((h) => h.tick === m.tick).length;
  }
  for (let i = 0; i < 3 * RAID_HZ; i++) {
    m.step();
    burns += burnHits(m, rival.slot).filter((h) => h.tick === m.tick).length;
  }
  assert.equal(burns, 0, 'no burn lands while she is down or after she is back');
});

test('a burn from fire laid over the attacks does not feed the attacker own hit rules', () => {
  const m = arena('flare');
  const [flare, , target] = m.combatants;
  // Fire over Flare's skills: Flame Burst leaves a burn of its own next to Ignite.
  flare.rageLoadout = {
    ...flare.rageLoadout,
    infusions: [
      {
        id: 'test:fire',
        element: 'fire',
        attacks: 'skills',
        onHit: { kind: 'burn', seconds: 6, powerScale: 0.5 },
      },
    ],
  };
  assert.ok(m.cast(0, 2, 2));
  target.z = 2;
  assert.ok(m.cast(0, 1));
  m.step();
  Object.assign(target, { x: 6, z: 4 });
  const ignite = () => flare.afflictions.find((held) => held.key === 'flare:burn');
  assert.ok(flare.afflictions.some((held) => held.key === 'test:fire'));
  // Ignite's four ticks plus the one Flame Burst added, and no more from the other burn's ticks.
  advance(m, 5 * RAID_HZ - 2);
  assert.ok(ignite(), 'Flame Burst lengthened Ignite once');
  advance(m, 3);
  assert.equal(ignite(), undefined, 'the other burn did not keep Ignite going');
});
