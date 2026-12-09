import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { raidRunnerHeight } from '../../../src/game/raid/movement/runner-motion.ts';
import { presentRaidTakeoffs } from '#presentation/raid/raid-jump-view.ts';

test('a published jump rises from the ground, rejoins the apex and lands on its authoritative tick', () => {
  const seats = [
    { actor: 1, hero: 'magnus' },
    { actor: 2, hero: 'hammer' },
  ];
  const host = new RaidRound(seats);
  const guest = new RaidRound(seats);
  const slot = host.slot(1);
  assert.ok(host.enqueue(1, { seq: 1, action: 'jump' }));
  let previous = 0;
  for (let tick = 1; tick <= 22; tick++) {
    assert.ok(guest.replay(host.advance(1)));
    for (const subtick of [0, 0.5]) {
      const view = presentRaidTakeoffs(guest.match, subtick, null);
      const actor = guest.match.combatants[slot];
      const rendered = raidRunnerHeight(view.combatants[slot], subtick);
      assert.equal(actor.jumping, 22 - tick);
      assert.equal(
        rendered,
        raidRunnerHeight(presentRaidTakeoffs(host.match, subtick, null).combatants[slot], subtick),
      );
      assert.ok(Math.abs(rendered - previous) < 0.3, 'one 60 Hz frame of the jump');
      if (tick === 1 && subtick === 0) {
        assert.equal(rendered, 0);
        assert.ok(raidRunnerHeight(actor) > 0.55);
      }
      if (tick >= 11) assert.equal(rendered, raidRunnerHeight(actor, subtick));
      previous = rendered;
    }
  }
  assert.equal(previous, 0);
});

test('offline controls, passive air movement and forced motion keep their own clocks', () => {
  const match = new RaidMatch(['hammer', 'longshot', 'hof', 'swift']);
  for (const runner of match.combatants) assert.ok(match.jump(runner.slot, true));
  match.step();
  const view = presentRaidTakeoffs(match, 0.5, 0);
  for (const slot of [0, 1, 2]) assert.equal(view.combatants[slot], match.combatants[slot]);
  assert.notEqual(view.combatants[3], match.combatants[3]);
  assert.ok(match.jump(1, true));
  match.step();
  assert.equal(presentRaidTakeoffs(match, 0.5, 0).combatants[1], match.combatants[1]);
  for (const overlay of [
    { launchDuration: 22 },
    { leap: { elapsed: 1 } },
    { dash: { elapsed: 1 } },
    { heroView: { escapeTicks: 1 } },
  ]) {
    const special = { combatants: [{ ...match.combatants[3], ...overlay }] };
    assert.equal(presentRaidTakeoffs(special, 0.5, 0), special);
  }
});
