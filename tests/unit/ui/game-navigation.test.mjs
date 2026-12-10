import assert from 'node:assert/strict';
import test from 'node:test';
import { isFieldScreenHash } from '../../../src/platform/browser/navigation/game-navigation.ts';

test('the team deathmatch has its own field screen beside hero TPS', () => {
  for (const hash of ['#/survival', '#/third-person', '#/deathmatch', '#/map-editor'])
    assert.equal(isFieldScreenHash(hash), true, hash);
  for (const hash of ['#/home', '#/ready', '#/third-person/deathmatch', ''])
    assert.equal(isFieldScreenHash(hash), false, hash);
});
