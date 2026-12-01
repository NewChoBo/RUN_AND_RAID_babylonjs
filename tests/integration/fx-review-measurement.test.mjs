import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureFxSkills } from '../../src/features/shop/fx-review/fx-review-measurement.ts';

test('FX measurements distinguish a delayed basic contact from a ranged instant hit', async () => {
  const hammer = (await measureFxSkills('hammer', false, 3)).at(-1);
  const longshot = (await measureFxSkills('longshot', false, 3)).at(-1);
  assert.equal(hammer.skill, 'basic');
  assert.deepEqual(hammer.timing.cues, [{ cue: 0, release: 7 }]);
  assert.deepEqual(
    hammer.timing.contacts.map(({ tick, numberTick }) => [tick, numberTick]),
    [[7, 7]],
  );
  assert.equal(longshot.timing.contacts[0].tick, 0);
  assert.equal((await measureFxSkills('hammer', false, 4)).at(-1).accepted, false);
});

test('FX timeline tracks a released shot separately from its contact and silence', async () => {
  const [shot] = await measureFxSkills('abyss', false, 3);
  assert.deepEqual(shot.timing.cues, [{ cue: 0, release: 8 }]);
  assert.deepEqual(
    shot.timing.contacts.map(({ tick, visual }) => [tick, visual]),
    [[12, 'magic']],
  );
  assert.deepEqual(shot.timing.conditions, [
    { side: 'target', effect: 'silence', from: 12, until: 42 },
  ]);
});

test('FX timeline retains the control handoff and damage ticks for periodic attacks', async () => {
  const freeze = (await measureFxSkills('froze', false, 3))[3];
  assert.deepEqual(
    freeze.timing.conditions.filter(({ effect }) => effect === 'stun' || effect === 'slow'),
    [
      { side: 'target', effect: 'stun', from: 1, until: 16 },
      { side: 'target', effect: 'slow', from: 16, until: 76 },
    ],
  );
  const poison = (await measureFxSkills('kali', false, 3))[1];
  assert.deepEqual(
    poison.timing.contacts.map(({ tick }) => tick),
    [37, 67, 97],
  );
  assert.equal(poison.hits, 3);
});
