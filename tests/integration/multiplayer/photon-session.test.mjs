import assert from 'node:assert/strict';
import test from 'node:test';
import { PhotonSession } from '../../../src/platform/photon/photon-session.ts';

test('closing while WASM initializes cancels the connection and room entry', async () => {
  const session = new PhotonSession();
  const calls = [];
  const open = () =>
    session.open(
      'unused',
      'cancel',
      'unused',
      () => calls.push('bind'),
      () => calls.push('enter'),
    );
  const loading = open();
  session.close();
  await loading;
  await open();
  session.close();
  assert.deepEqual(calls, []);
});
