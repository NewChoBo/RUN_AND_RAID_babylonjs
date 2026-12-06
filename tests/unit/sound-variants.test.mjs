import assert from 'node:assert/strict';
import test from 'node:test';
import { createVariantPicker } from '#presentation/combat/audio/sound-variants.ts';

test('a sound with several takes never plays the same one twice in a row', () => {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = createVariantPicker(random);
  const takes = ['a', 'b', 'c'];
  const heard = [];
  for (let i = 0; i < 300; i++) heard.push(pick('shot', takes));
  for (let i = 1; i < heard.length; i++) assert.notEqual(heard[i], heard[i - 1]);
  for (const take of takes) {
    const share = heard.filter((h) => h === take).length / heard.length;
    assert.ok(share > 0.25 && share < 0.42, `${take} plays about a third of the time: ${share}`);
  }
});

test('one take always plays, none plays nothing, and sounds keep their own history', () => {
  const pick = createVariantPicker(() => 0);
  assert.equal(pick('ko', ['only']), 'only');
  assert.equal(pick('ko', ['only']), 'only');
  assert.equal(pick('empty', []), undefined);
  assert.equal(pick('a', ['x', 'y']), 'x');
  assert.equal(pick('b', ['x', 'y']), 'x');
  assert.equal(pick('a', ['x', 'y']), 'y');
});
